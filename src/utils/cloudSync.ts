import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AttachmentImage,
  ChatMessage,
  ChatSession,
  GeneratedImage,
  ImageAspectRatio,
} from '../types/chat';

const MAX_CLOUD_IMAGE_CHARS = 580_000;
const MAX_CONTENT_CHARS = 95_000;
const MAX_TITLE_CHARS = 155;
const MAX_PROMPT_CHARS = 950;
const MAX_NAME_CHARS = 115;
const MAX_SPECIALTY_CHARS = 115;
const MAX_IMAGE_NAME_CHARS = 190;
const MAX_ID_CHARS = 120;
const MAX_SESSIONS_QUERY = 40;
const MAX_MESSAGES_PER_SESSION = 150;
const MAX_IMAGES_QUERY = 160;

interface CloudSessionDoc {
  id: string;
  ownerId: string;
  title: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface CloudMessageDoc {
  id: string;
  sessionId: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  orderMs: number;
  requestKind?: 'text' | 'image' | 'video';
  requestAspectRatio?: ImageAspectRatio;
  isError?: boolean;
  feedback?: 'like' | 'dislike' | 'none';
  attachmentImageIds?: string[];
  generatedImageIds?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface CloudImageDoc {
  id: string;
  ownerId: string;
  sessionId: string;
  kind: 'generated' | 'attachment';
  name?: string;
  prompt?: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  aspectRatio?: ImageAspectRatio;
  dataUrl: string;
  createdAt?: Timestamp;
}

const syncedSessionIds = new Set<string>();
const syncedMessageIds = new Set<string>();
const syncedImageIds = new Set<string>();

export function resetCloudSyncCache(): void {
  syncedSessionIds.clear();
  syncedMessageIds.clear();
  syncedImageIds.clear();
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, MAX_ID_CHARS);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function clampString(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function normalizeMimeType(mime: string | undefined, dataUrl: string): 'image/webp' | 'image/jpeg' | 'image/png' {
  if (dataUrl.startsWith('data:image/jpeg;base64,')) return 'image/jpeg';
  if (dataUrl.startsWith('data:image/webp;base64,')) return 'image/webp';
  if (dataUrl.startsWith('data:image/png;base64,')) return 'image/png';
  if (mime === 'image/jpeg') return 'image/jpeg';
  if (mime === 'image/webp') return 'image/webp';
  return 'image/png';
}

function isValidStoredImagePrefix(dataUrl: string): boolean {
  return (
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/webp;base64,') ||
    dataUrl.startsWith('data:image/png;base64,')
  );
}

/**
 * Compresses an image data URL on the client so it fits comfortably under
 * Firestore's 1 MiB document size cap (targeting <= 580 KB).
 */
export async function compressImageForCloud(
  sourceDataUrl: string,
  preferredMime: string = 'image/webp'
): Promise<{ dataUrl: string; mimeType: 'image/webp' | 'image/jpeg' | 'image/png' } | null> {
  if (!sourceDataUrl || !sourceDataUrl.startsWith('data:image/')) {
    return null;
  }

  if (
    isValidStoredImagePrefix(sourceDataUrl) &&
    sourceDataUrl.length >= 30 &&
    sourceDataUrl.length <= MAX_CLOUD_IMAGE_CHARS
  ) {
    return {
      dataUrl: sourceDataUrl,
      mimeType: normalizeMimeType(preferredMime, sourceDataUrl),
    };
  }

  if (typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const steps: Array<{ maxDim: number; quality: number; mime: 'image/webp' | 'image/jpeg' }> = [
        { maxDim: 1024, quality: 0.78, mime: 'image/webp' },
        { maxDim: 896, quality: 0.68, mime: 'image/webp' },
        { maxDim: 768, quality: 0.65, mime: 'image/jpeg' },
        { maxDim: 640, quality: 0.56, mime: 'image/jpeg' },
        { maxDim: 512, quality: 0.5, mime: 'image/jpeg' },
      ];

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      for (const step of steps) {
        const ratio = Math.min(1, step.maxDim / Math.max(img.width || 1, img.height || 1));
        canvas.width = Math.max(1, Math.round((img.width || 1) * ratio));
        canvas.height = Math.max(1, Math.round((img.height || 1) * ratio));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const candidate = canvas.toDataURL(step.mime, step.quality);
        if (
          isValidStoredImagePrefix(candidate) &&
          candidate.length >= 30 &&
          candidate.length <= MAX_CLOUD_IMAGE_CHARS
        ) {
          resolve({
            dataUrl: candidate,
            mimeType: normalizeMimeType(step.mime, candidate),
          });
          return;
        }
      }

      resolve(null);
    };
    img.onerror = () => resolve(null);
    img.src = sourceDataUrl;
  });
}

function toBase64Payload(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : '';
}

function timestampToMs(ts: Timestamp | undefined, fallback: number): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return fallback;
}

export async function ensureCloudUserProfile(
  firebaseUser: User,
  specialtyFallback = 'Architecture & Design'
): Promise<{ name: string; email: string; specialty: string; photoUrl?: string }> {
  const uid = firebaseUser.uid;
  const email = firebaseUser.email || '';
  const displayName = clampString(
    (firebaseUser.displayName || email.split('@')[0] || 'Nexa Member').trim(),
    MAX_NAME_CHARS
  );
  const photoUrl = firebaseUser.photoURL ? clampString(firebaseUser.photoURL, 950) : undefined;
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let existingData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      existingData = snap.data() as Record<string, unknown>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!existingData) {
    const payload: Record<string, unknown> = {
      uid,
      name: displayName,
      email,
      specialty: clampString(specialtyFallback, MAX_SPECIALTY_CHARS),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoUrl) payload.photoUrl = photoUrl;
    try {
      await setDoc(userRef, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    return { name: displayName, email, specialty: specialtyFallback, photoUrl };
  }

  const savedSpecialty =
    typeof existingData.specialty === 'string' && existingData.specialty.trim()
      ? existingData.specialty
      : specialtyFallback;
  const savedName =
    typeof existingData.name === 'string' && existingData.name.trim()
      ? existingData.name
      : displayName;
  const savedPhoto =
    typeof existingData.photoUrl === 'string' ? existingData.photoUrl : photoUrl;

  const needsUpdate =
    (photoUrl && photoUrl !== existingData.photoUrl) ||
    (displayName && displayName !== existingData.name && existingData.name === email.split('@')[0]);

  if (needsUpdate) {
    const patch: Record<string, unknown> = {
      name: displayName,
      specialty: clampString(savedSpecialty, MAX_SPECIALTY_CHARS),
      updatedAt: serverTimestamp(),
    };
    if (photoUrl) patch.photoUrl = photoUrl;
    try {
      await updateDoc(userRef, patch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  return {
    name: savedName,
    email,
    specialty: savedSpecialty,
    photoUrl: savedPhoto,
  };
}

export async function loadAllUserSessionsFromCloud(uid: string): Promise<ChatSession[]> {
  const sessionsPath = `users/${uid}/sessions`;
  const imagesPath = `users/${uid}/images`;

  const [sessionsSnap, imagesSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'users', uid, 'sessions'),
        where('ownerId', '==', uid),
        limit(MAX_SESSIONS_QUERY)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, sessionsPath)),
    getDocs(
      query(
        collection(db, 'users', uid, 'images'),
        where('ownerId', '==', uid),
        limit(MAX_IMAGES_QUERY)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, imagesPath)),
  ]);

  const imagesById = new Map<string, CloudImageDoc>();
  imagesSnap.docs.forEach((docSnap) => {
    const imgData = docSnap.data() as CloudImageDoc;
    imagesById.set(docSnap.id, imgData);
    syncedImageIds.add(docSnap.id);
  });

  const sessionDocs = sessionsSnap.docs
    .map((docSnap) => docSnap.data() as CloudSessionDoc)
    .sort((a, b) => timestampToMs(b.updatedAt, 0) - timestampToMs(a.updatedAt, 0));

  const hydratedSessions: ChatSession[] = await Promise.all(
    sessionDocs.map(async (sessionDoc) => {
      syncedSessionIds.add(sessionDoc.id);
      const messagesPath = `users/${uid}/sessions/${sessionDoc.id}/messages`;
      const messagesSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'sessions', sessionDoc.id, 'messages'),
          where('ownerId', '==', uid),
          limit(MAX_MESSAGES_PER_SESSION)
        )
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, messagesPath));

      const messages: ChatMessage[] = messagesSnap.docs
        .map((docSnap) => {
          const m = docSnap.data() as CloudMessageDoc;
          syncedMessageIds.add(`${sessionDoc.id}/${m.id}`);

          const attachments: AttachmentImage[] = (m.attachmentImageIds || [])
            .map((imgId) => imagesById.get(imgId))
            .filter((item): item is CloudImageDoc => Boolean(item && item.dataUrl))
            .map((item) => ({
              id: item.id,
              name: item.name || 'image.png',
              mimeType: item.mimeType,
              data: toBase64Payload(item.dataUrl),
              previewUrl: item.dataUrl,
            }));

          const generatedImages: GeneratedImage[] = (m.generatedImageIds || [])
            .map((imgId) => imagesById.get(imgId))
            .filter((item): item is CloudImageDoc => Boolean(item && item.dataUrl))
            .map((item) => ({
              id: item.id,
              mimeType: item.mimeType,
              dataUrl: item.dataUrl,
              prompt: item.prompt || '',
              aspectRatio: item.aspectRatio,
            }));

          const msg: ChatMessage = {
            id: m.id,
            role: m.role,
            content: m.content || '',
            createdAt: typeof m.orderMs === 'number' ? m.orderMs : timestampToMs(m.createdAt, Date.now()),
          };

          if (m.requestKind) msg.requestKind = m.requestKind;
          if (m.requestAspectRatio) msg.requestAspectRatio = m.requestAspectRatio;
          if (m.isError) msg.isError = true;
          if (m.feedback === 'like' || m.feedback === 'dislike') {
            msg.feedback = m.feedback;
          } else if (m.feedback === 'none') {
            msg.feedback = null;
          }
          if (attachments.length > 0) msg.images = attachments;
          if (generatedImages.length > 0) msg.generatedImages = generatedImages;

          return msg;
        })
        .sort((a, b) => a.createdAt - b.createdAt);

      return {
        id: sessionDoc.id,
        title: sessionDoc.title || 'New Design Session',
        messages,
        updatedAt: timestampToMs(sessionDoc.updatedAt, Date.now()),
      };
    })
  );

  return hydratedSessions;
}

export async function syncSessionToCloud(uid: string, session: ChatSession): Promise<void> {
  if (!uid || !session?.id || session.messages.length === 0) return;

  const sessionId = sanitizeDocId(session.id, 'chat');
  const sessionPath = `users/${uid}/sessions/${sessionId}`;
  const sessionRef = doc(db, 'users', uid, 'sessions', sessionId);
  const safeTitle = clampString((session.title || 'New Design Session').trim(), MAX_TITLE_CHARS) || 'New Design Session';

  // Compress any not-yet-synced images first so Firestore writes stay atomic & fast
  const pendingImages: Array<{ id: string; payload: Record<string, unknown> }> = [];
  const messagePrepared: Array<{
    msgId: string;
    msg: ChatMessage;
    attachmentIds: string[];
    generatedIds: string[];
  }> = [];

  for (const msg of session.messages.slice(-MAX_MESSAGES_PER_SESSION)) {
    const msgId = sanitizeDocId(msg.id, msg.role);
    const attachmentIds: string[] = [];
    const generatedIds: string[] = [];

    for (const att of (msg.images || []).slice(0, 4)) {
      const imgId = sanitizeDocId(att.id, 'att');
      attachmentIds.push(imgId);
      if (!syncedImageIds.has(imgId)) {
        const rawUrl =
          att.previewUrl && att.previewUrl.startsWith('data:image/')
            ? att.previewUrl
            : att.data
            ? `data:${att.mimeType || 'image/png'};base64,${att.data}`
            : '';
        if (rawUrl) {
          const compressed = await compressImageForCloud(rawUrl, att.mimeType);
          if (compressed) {
            pendingImages.push({
              id: imgId,
              payload: {
                id: imgId,
                ownerId: uid,
                sessionId,
                kind: 'attachment',
                name: clampString(att.name || 'attachment.png', MAX_IMAGE_NAME_CHARS),
                mimeType: compressed.mimeType,
                dataUrl: compressed.dataUrl,
                createdAt: serverTimestamp(),
              },
            });
          } else {
            attachmentIds.pop();
          }
        } else {
          attachmentIds.pop();
        }
      }
    }

    for (const gen of (msg.generatedImages || []).slice(0, 4)) {
      const imgId = sanitizeDocId(gen.id, 'gen');
      generatedIds.push(imgId);
      if (!syncedImageIds.has(imgId) && gen.dataUrl) {
        const compressed = await compressImageForCloud(gen.dataUrl, gen.mimeType);
        if (compressed) {
          const payload: Record<string, unknown> = {
            id: imgId,
            ownerId: uid,
            sessionId,
            kind: 'generated',
            prompt: clampString(gen.prompt || '', MAX_PROMPT_CHARS),
            mimeType: compressed.mimeType,
            dataUrl: compressed.dataUrl,
            createdAt: serverTimestamp(),
          };
          if (gen.aspectRatio) payload.aspectRatio = gen.aspectRatio;
          pendingImages.push({ id: imgId, payload });
        } else {
          generatedIds.pop();
        }
      }
    }

    messagePrepared.push({ msgId, msg, attachmentIds, generatedIds });
  }

  // Upsert session + newly created messages + newly created images in a batch
  const batch = writeBatch(db);
  let hasBatchWrites = false;

  if (!syncedSessionIds.has(sessionId)) {
    batch.set(sessionRef, {
      id: sessionId,
      ownerId: uid,
      title: safeTitle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    hasBatchWrites = true;
  } else {
    batch.update(sessionRef, {
      title: safeTitle,
      updatedAt: serverTimestamp(),
    });
    hasBatchWrites = true;
  }

  for (const img of pendingImages) {
    batch.set(doc(db, 'users', uid, 'images', img.id), img.payload);
    hasBatchWrites = true;
  }

  const updates: Array<{ path: string; ref: ReturnType<typeof doc>; payload: Record<string, unknown> }> = [];

  for (const entry of messagePrepared) {
    const key = `${sessionId}/${entry.msgId}`;
    const msgRef = doc(db, 'users', uid, 'sessions', sessionId, 'messages', entry.msgId);
    const msgPath = `users/${uid}/sessions/${sessionId}/messages/${entry.msgId}`;
    const safeContent = clampString(entry.msg.content || '', MAX_CONTENT_CHARS);

    if (!syncedMessageIds.has(key)) {
      const payload: Record<string, unknown> = {
        id: entry.msgId,
        sessionId,
        ownerId: uid,
        role: entry.msg.role,
        content: safeContent,
        orderMs: typeof entry.msg.createdAt === 'number' ? entry.msg.createdAt : Date.now(),
        attachmentImageIds: entry.attachmentIds,
        generatedImageIds: entry.generatedIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (entry.msg.requestKind) payload.requestKind = entry.msg.requestKind;
      if (entry.msg.requestAspectRatio) payload.requestAspectRatio = entry.msg.requestAspectRatio;
      if (typeof entry.msg.isError === 'boolean') payload.isError = entry.msg.isError;
      if (entry.msg.feedback === 'like' || entry.msg.feedback === 'dislike') {
        payload.feedback = entry.msg.feedback;
      } else if (entry.msg.feedback === null) {
        payload.feedback = 'none';
      }
      batch.set(msgRef, payload);
      hasBatchWrites = true;
    } else if (entry.msg.role === 'assistant') {
      const patch: Record<string, unknown> = {
        content: safeContent,
        isError: Boolean(entry.msg.isError),
        generatedImageIds: entry.generatedIds,
        attachmentImageIds: entry.attachmentIds,
        updatedAt: serverTimestamp(),
      };
      if (entry.msg.requestKind) patch.requestKind = entry.msg.requestKind;
      if (entry.msg.requestAspectRatio) patch.requestAspectRatio = entry.msg.requestAspectRatio;
      updates.push({ path: msgPath, ref: msgRef, payload: patch });
    }
  }

  if (hasBatchWrites) {
    try {
      await batch.commit();
      syncedSessionIds.add(sessionId);
      pendingImages.forEach((img) => syncedImageIds.add(img.id));
      messagePrepared.forEach((entry) => syncedMessageIds.add(`${sessionId}/${entry.msgId}`));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, sessionPath);
    }
  }

  for (const upd of updates) {
    try {
      await updateDoc(upd.ref, upd.payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, upd.path);
    }
  }
}

export async function updateMessageFeedbackInCloud(
  uid: string,
  sessionId: string,
  messageId: string,
  feedback: 'like' | 'dislike' | null
): Promise<void> {
  const safeSessionId = sanitizeDocId(sessionId, 'chat');
  const safeMsgId = sanitizeDocId(messageId, 'msg');
  if (!syncedMessageIds.has(`${safeSessionId}/${safeMsgId}`)) return;

  const path = `users/${uid}/sessions/${safeSessionId}/messages/${safeMsgId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'sessions', safeSessionId, 'messages', safeMsgId), {
      feedback: feedback ?? 'none',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSessionFromCloud(uid: string, sessionId: string): Promise<void> {
  const safeSessionId = sanitizeDocId(sessionId, 'chat');
  const sessionPath = `users/${uid}/sessions/${safeSessionId}`;

  const [msgsSnap, imgsSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'users', uid, 'sessions', safeSessionId, 'messages'),
        where('ownerId', '==', uid),
        limit(MAX_MESSAGES_PER_SESSION)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, `${sessionPath}/messages`)),
    getDocs(
      query(
        collection(db, 'users', uid, 'images'),
        where('ownerId', '==', uid),
        limit(MAX_IMAGES_QUERY)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/images`)),
  ]);

  const batch = writeBatch(db);
  for (const msgDoc of msgsSnap.docs) {
    batch.delete(msgDoc.ref);
    syncedMessageIds.delete(`${safeSessionId}/${msgDoc.id}`);
  }
  for (const imgDoc of imgsSnap.docs) {
    const data = imgDoc.data() as CloudImageDoc;
    if (data.sessionId === safeSessionId) {
      batch.delete(imgDoc.ref);
      syncedImageIds.delete(imgDoc.id);
    }
  }
  batch.delete(doc(db, 'users', uid, 'sessions', safeSessionId));

  try {
    await batch.commit();
    syncedSessionIds.delete(safeSessionId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, sessionPath);
  }
}

export async function clearAllUserChatsInCloud(uid: string): Promise<void> {
  const sessionsSnap = await getDocs(
    query(
      collection(db, 'users', uid, 'sessions'),
      where('ownerId', '==', uid),
      limit(MAX_SESSIONS_QUERY)
    )
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/sessions`));

  for (const sDoc of sessionsSnap.docs) {
    await deleteSessionFromCloud(uid, sDoc.id);
  }

  // Delete any stray remaining images
  const imgsSnap = await getDocs(
    query(
      collection(db, 'users', uid, 'images'),
      where('ownerId', '==', uid),
      limit(MAX_IMAGES_QUERY)
    )
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/images`));

  for (const imgDoc of imgsSnap.docs) {
    try {
      await deleteDoc(imgDoc.ref);
      syncedImageIds.delete(imgDoc.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/images/${imgDoc.id}`);
    }
  }
  resetCloudSyncCache();
}
