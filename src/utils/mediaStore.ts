import type { ChatSession } from '../types/chat';

const DB_NAME = 'nexa_arch_media_v1';
const STORE_NAME = 'media';
const DB_VERSION = 1;
const IDB_PREFIX = 'idb://';
const MIN_OFFLOAD_CHARS = 8192;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function isIdbRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(IDB_PREFIX);
}

function extractIdbKey(ref: string): string {
  return ref.slice(IDB_PREFIX.length);
}

function shouldOffloadValue(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < MIN_OFFLOAD_CHARS) return false;
  if (value.startsWith(IDB_PREFIX)) return false;
  if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/')) {
    return false;
  }
  return true;
}

async function putMediaBatch(entries: Array<[string, string]>): Promise<Set<string>> {
  const savedKeys = new Set<string>();
  if (entries.length === 0) return savedKeys;

  const db = await openMediaDb();
  if (!db) return savedKeys;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const [key, value] of entries) {
        store.put(value, key);
        savedKeys.add(key);
      }
      tx.oncomplete = () => resolve(savedKeys);
      tx.onerror = () => resolve(new Set());
      tx.onabort = () => resolve(new Set());
    } catch {
      resolve(new Set());
    }
  });
}

async function getMediaBatch(keys: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (keys.length === 0) return result;

  const db = await openMediaDb();
  if (!db) return result;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => {
          if (typeof req.result === 'string' && req.result.length > 0) {
            result.set(key, req.result);
          }
        };
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => resolve(result);
      tx.onabort = () => resolve(result);
    } catch {
      resolve(result);
    }
  });
}

function collectReferencedKeys(sessions: ChatSession[]): Set<string> {
  const keys = new Set<string>();
  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.generatedImages) {
        for (let i = 0; i < msg.generatedImages.length; i += 1) {
          const img = msg.generatedImages[i];
          const key = `gen:${session.id}:${msg.id}:${img.id || i}`;
          keys.add(key);
          if (isIdbRef(img.dataUrl)) keys.add(extractIdbKey(img.dataUrl));
        }
      }
      if (msg.images) {
        for (let i = 0; i < msg.images.length; i += 1) {
          const img = msg.images[i];
          const base = `att:${session.id}:${msg.id}:${img.id || i}`;
          keys.add(`${base}:data`);
          keys.add(`${base}:prev`);
          if (isIdbRef(img.data)) keys.add(extractIdbKey(img.data));
          if (isIdbRef(img.previewUrl)) keys.add(extractIdbKey(img.previewUrl));
        }
      }
      if (msg.generatedVideo?.referencePreviewUrl) {
        keys.add(`vid:${session.id}:${msg.id}:ref`);
        if (isIdbRef(msg.generatedVideo.referencePreviewUrl)) {
          keys.add(extractIdbKey(msg.generatedVideo.referencePreviewUrl));
        }
      }
    }
  }
  return keys;
}

/**
 * Offloads large base64/data URL image payloads into IndexedDB and returns a compact
 * copy of sessions containing `idb://...` references safe for localStorage (~5MB cap).
 */
export async function dehydrateSessionsForStorage(
  sessions: ChatSession[]
): Promise<ChatSession[]> {
  const entriesToSave: Array<[string, string]> = [];

  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.generatedImages) {
        for (let i = 0; i < msg.generatedImages.length; i += 1) {
          const img = msg.generatedImages[i];
          if (shouldOffloadValue(img.dataUrl)) {
            entriesToSave.push([`gen:${session.id}:${msg.id}:${img.id || i}`, img.dataUrl]);
          }
        }
      }
      if (msg.images) {
        for (let i = 0; i < msg.images.length; i += 1) {
          const img = msg.images[i];
          const base = `att:${session.id}:${msg.id}:${img.id || i}`;
          if (shouldOffloadValue(img.data)) {
            entriesToSave.push([`${base}:data`, img.data]);
          }
          if (shouldOffloadValue(img.previewUrl)) {
            entriesToSave.push([`${base}:prev`, img.previewUrl]);
          }
        }
      }
      if (shouldOffloadValue(msg.generatedVideo?.referencePreviewUrl)) {
        entriesToSave.push([
          `vid:${session.id}:${msg.id}:ref`,
          msg.generatedVideo.referencePreviewUrl,
        ]);
      }
    }
  }

  if (entriesToSave.length === 0) return sessions;

  const savedKeys = await putMediaBatch(entriesToSave);
  if (savedKeys.size === 0) return sessions;

  return sessions.map((session) => ({
    ...session,
    messages: session.messages.map((msg) => {
      let nextGen = msg.generatedImages;
      if (msg.generatedImages) {
        nextGen = msg.generatedImages.map((img, i) => {
          const key = `gen:${session.id}:${msg.id}:${img.id || i}`;
          return savedKeys.has(key) ? { ...img, dataUrl: `${IDB_PREFIX}${key}` } : img;
        });
      }

      let nextImages = msg.images;
      if (msg.images) {
        nextImages = msg.images.map((img, i) => {
          const base = `att:${session.id}:${msg.id}:${img.id || i}`;
          const dataKey = `${base}:data`;
          const prevKey = `${base}:prev`;
          const hasData = savedKeys.has(dataKey);
          const hasPrev = savedKeys.has(prevKey);
          if (!hasData && !hasPrev) return img;
          return {
            ...img,
            data: hasData ? `${IDB_PREFIX}${dataKey}` : img.data,
            previewUrl: hasPrev ? `${IDB_PREFIX}${prevKey}` : img.previewUrl,
          };
        });
      }

      let nextVideo = msg.generatedVideo;
      if (msg.generatedVideo) {
        const refKey = `vid:${session.id}:${msg.id}:ref`;
        if (savedKeys.has(refKey)) {
          nextVideo = { ...msg.generatedVideo, referencePreviewUrl: `${IDB_PREFIX}${refKey}` };
        }
      }

      if (
        nextGen === msg.generatedImages &&
        nextImages === msg.images &&
        nextVideo === msg.generatedVideo
      ) {
        return msg;
      }

      return {
        ...msg,
        generatedImages: nextGen,
        images: nextImages,
        generatedVideo: nextVideo,
      };
    }),
  }));
}

/**
 * Resolves any `idb://...` placeholders back into their original data URLs/base64 payloads
 * after reading sessions from localStorage on app load.
 */
export async function hydrateSessionsFromStorage(
  sessions: ChatSession[]
): Promise<{ sessions: ChatSession[]; changed: boolean }> {
  const keysToFetch = new Set<string>();

  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.generatedImages) {
        for (const img of msg.generatedImages) {
          if (isIdbRef(img.dataUrl)) keysToFetch.add(extractIdbKey(img.dataUrl));
        }
      }
      if (msg.images) {
        for (const img of msg.images) {
          if (isIdbRef(img.data)) keysToFetch.add(extractIdbKey(img.data));
          if (isIdbRef(img.previewUrl)) keysToFetch.add(extractIdbKey(img.previewUrl));
        }
      }
      if (isIdbRef(msg.generatedVideo?.referencePreviewUrl)) {
        keysToFetch.add(extractIdbKey(msg.generatedVideo.referencePreviewUrl));
      }
    }
  }

  if (keysToFetch.size === 0) {
    return { sessions, changed: false };
  }

  const resolved = await getMediaBatch(Array.from(keysToFetch));
  let changed = false;

  const hydrated = sessions.map((session) => ({
    ...session,
    messages: session.messages.map((msg) => {
      let msgChanged = false;

      const nextGen = msg.generatedImages?.map((img) => {
        if (!isIdbRef(img.dataUrl)) return img;
        const val = resolved.get(extractIdbKey(img.dataUrl));
        if (val) {
          msgChanged = true;
          return { ...img, dataUrl: val };
        }
        return img;
      });

      const nextImages = msg.images?.map((img) => {
        let imgChanged = false;
        let data = img.data;
        let previewUrl = img.previewUrl;
        if (isIdbRef(data)) {
          const val = resolved.get(extractIdbKey(data));
          if (val) {
            data = val;
            imgChanged = true;
          }
        }
        if (isIdbRef(previewUrl)) {
          const val = resolved.get(extractIdbKey(previewUrl));
          if (val) {
            previewUrl = val;
            imgChanged = true;
          }
        }
        if (!imgChanged) return img;
        msgChanged = true;
        return { ...img, data, previewUrl };
      });

      let nextVideo = msg.generatedVideo;
      if (msg.generatedVideo && isIdbRef(msg.generatedVideo.referencePreviewUrl)) {
        const val = resolved.get(extractIdbKey(msg.generatedVideo.referencePreviewUrl));
        if (val) {
          msgChanged = true;
          nextVideo = { ...msg.generatedVideo, referencePreviewUrl: val };
        }
      }

      if (!msgChanged) return msg;
      changed = true;
      return {
        ...msg,
        generatedImages: nextGen,
        images: nextImages,
        generatedVideo: nextVideo,
      };
    }),
  }));

  return { sessions: hydrated, changed };
}

export async function pruneOrphanedMedia(activeSessions: ChatSession[]): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;

  const keepKeys = collectReferencedKeys(activeSessions);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const allKeys = req.result || [];
        for (const rawKey of allKeys) {
          if (typeof rawKey === 'string' && !keepKeys.has(rawKey)) {
            store.delete(rawKey);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllStoredMedia(): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function isPendingMediaRef(value: unknown): boolean {
  return isIdbRef(value);
}
