import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut, type User as FirebaseUser } from 'firebase/auth';
import { auth } from './firebase';
import {
  clearAllUserChatsInCloud,
  deleteSessionFromCloud,
  ensureCloudUserProfile,
  loadAllUserSessionsFromCloud,
  resetCloudSyncCache,
  syncSessionToCloud,
  updateMessageFeedbackInCloud,
} from './utils/cloudSync';
import { AdminSettingsPage } from './components/AdminSettingsPage';
import { AuthModal } from './components/AuthModal';
import {
  ChatWorkspace,
  type RateLimitAlert,
  type SendMessageOptions,
} from './components/ChatWorkspace';
import { ImagesGalleryModal } from './components/ImagesGalleryModal';
import { MemoryModal } from './components/MemoryModal';
import { PricingModal } from './components/PricingModal';
import { SettingsModal, type ThemeMode } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import type {
  AssistantMode,
  AttachmentImage,
  ChatMessage,
  ChatSession,
  GeneratedImage,
  GeneratedVideo,
  ImageAspectRatio,
  MemoryCategory,
  MemoryItem,
  MemorySource,
  PlanTierId,
  UserProfile,
} from './types/chat';
import {
  computeUsageQuota,
  FREE_IMAGE_LIMIT,
  FREE_TEXT_LIMIT,
  isUnlimitedUser,
  loadOrSeedUsageLog,
  pruneUsageLog,
  saveUsageLog,
  type UsageLog,
} from './utils/rateLimits';
import {
  extractReadableHtmlError,
  formatResponseError,
  isGatewayStatus,
  isHtmlResponse,
  isRawHtmlPayload,
  safeReadJson,
  sanitizeErrorMessage,
} from './utils/apiHelpers';
import {
  clearAllStoredMedia,
  dehydrateSessionsForStorage,
  hydrateSessionsFromStorage,
  pruneOrphanedMedia,
} from './utils/mediaStore';
import { detectImageGenerationIntent } from './utils/imageIntent';

const SESSIONS_STORAGE_KEY = 'nexa_arch_sessions_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'nexa_arch_active_session_v1';
const USER_STORAGE_KEY = 'nexa_arch_user_v1';
const MODE_STORAGE_KEY = 'nexa_arch_mode_v2';
const MEMORY_STORAGE_KEY = 'nexa_arch_memory_v1';
const THEME_STORAGE_KEY = 'nexa_arch_theme_v1';

function extractInstantLocalFacts(text: string): Array<{ fact: string; category: MemoryCategory }> {
  const results: Array<{ fact: string; category: MemoryCategory }> = [];
  const trimmed = text.trim();

  const nameMatch = trimmed.match(
    /\b(?:my name is|call me|i am|i'm)\s+([A-Z][a-zA-Z]{1,24}(?:\s+[A-Z][a-zA-Z]{1,24})?)\b/i
  );
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    const blocked = /^(a|an|the|looking|trying|studying|building|having|feeling|here|fine|good|okay|ok|sorry|ready|back|new|student|developer|architect|designer)$/i;
    if (!blocked.test(candidate)) {
      results.push({ fact: `Name: ${candidate}`, category: 'profile' });
    }
  }

  const rememberMatch = trimmed.match(/\bremember\s+(?:that\s+)?([^.!?\n]{5,90})/i);
  if (rememberMatch?.[1]) {
    results.push({ fact: rememberMatch[1].trim(), category: 'preference' });
  }

  return results;
}

const MEMORY_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'about',
  'user',
  'name',
  'focus',
  'loves',
  'love',
  'likes',
  'like',
  'prefers',
  'prefer',
  'wants',
  'want',
  'preparing',
  'studying',
  'working',
  'style',
  'styles',
  'design',
  'goal',
  'goals',
  'favorite',
  'favourite',
  'very',
  'always',
  'also',
  'speaks',
  'uses',
]);

function getMemorySessionIds(item: MemoryItem): string[] {
  const raw: string[] = [];
  if (Array.isArray(item.sessionIds)) {
    for (const id of item.sessionIds) {
      if (typeof id === 'string' && id.trim()) raw.push(id.trim());
    }
  }
  if (typeof item.sessionId === 'string' && item.sessionId.trim()) {
    raw.push(item.sessionId.trim());
  }
  return Array.from(new Set(raw));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function factMatchesSession(fact: string, session: ChatSession): boolean {
  const userText = session.messages
    .filter((m) => m.role === 'user' && m.content.trim().length > 0)
    .map((m) => m.content.toLowerCase())
    .join('\n');
  if (!userText) return false;

  const clean = fact.trim().toLowerCase();
  if (!clean) return false;

  if (clean.startsWith('name:')) {
    const nameVal = clean.slice(5).trim();
    if (!nameVal) return false;
    const regex = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(nameVal)}([^\\p{L}\\p{N}]|$)`, 'u');
    return regex.test(userText);
  }

  const stripped = clean.replace(/^(focus|location|profession|role|hobby):\s*/i, '');
  if (stripped.length >= 4 && userText.includes(stripped)) {
    return true;
  }

  const tokens = Array.from(
    new Set(
      (stripped.match(/[\p{L}\p{N}]{2,}/gu) || []).filter(
        (token) => token.length >= 3 && !MEMORY_STOPWORDS.has(token)
      )
    )
  );
  if (tokens.length === 0) return false;

  const matchedCount = tokens.filter((token) => userText.includes(token)).length;
  if (tokens.length === 1) return matchedCount === 1;
  if (tokens.length === 2) return matchedCount === 2;
  return matchedCount / tokens.length >= 0.6;
}

function reconcileMemoriesWithSessions(
  rawMemories: MemoryItem[],
  sessions: ChatSession[],
  userProfile?: UserProfile
): MemoryItem[] {
  const activeSessions = sessions.filter((s) => s.messages.some((m) => m.role === 'user'));
  const activeSessionIds = new Set(activeSessions.map((s) => s.id));
  const signedInNameFact =
    userProfile?.isSignedIn && userProfile.name.trim()
      ? `name: ${userProfile.name.trim().toLowerCase()}`
      : '';
  const signedInFocusFact =
    userProfile?.isSignedIn && userProfile.specialty.trim()
      ? `focus: ${userProfile.specialty.trim().toLowerCase()}`
      : '';

  const reconciled: MemoryItem[] = [];
  for (const item of rawMemories) {
    if (!item || typeof item.fact !== 'string' || !item.fact.trim()) continue;

    if (item.source === 'manual') {
      reconciled.push(item);
      continue;
    }

    if (item.source === 'profile') {
      if (userProfile?.isSignedIn) {
        reconciled.push(item);
      }
      continue;
    }

    const linkedIds = getMemorySessionIds(item);
    if (item.source === 'chat' || linkedIds.length > 0) {
      const survivingIds = linkedIds.filter((id) => activeSessionIds.has(id));
      if (survivingIds.length === 0) {
        continue;
      }
      reconciled.push({
        ...item,
        source: 'chat',
        sessionIds: survivingIds,
        sessionId: survivingIds[survivingIds.length - 1],
      });
      continue;
    }

    // Legacy memory from before session tracking: bind to existing matching chat(s) or drop if deleted
    const lowerFact = item.fact.trim().toLowerCase();
    if (
      (signedInNameFact && lowerFact === signedInNameFact) ||
      (signedInFocusFact && lowerFact === signedInFocusFact)
    ) {
      reconciled.push({ ...item, source: 'profile' });
      continue;
    }

    const matchedSessionIds = activeSessions
      .filter((s) => factMatchesSession(item.fact, s))
      .map((s) => s.id);
    if (matchedSessionIds.length > 0) {
      reconciled.push({
        ...item,
        source: 'chat',
        sessionIds: matchedSessionIds,
        sessionId: matchedSessionIds[matchedSessionIds.length - 1],
      });
    }
  }

  return reconciled.slice(0, 25);
}

function removeSessionFromMemories(
  prev: MemoryItem[],
  removedIds: Set<string>
): MemoryItem[] {
  if (removedIds.size === 0) return prev;
  const next: MemoryItem[] = [];
  for (const item of prev) {
    if (item.source === 'manual' || item.source === 'profile') {
      next.push(item);
      continue;
    }
    const linked = getMemorySessionIds(item);
    if (linked.length === 0) {
      continue;
    }
    const surviving = linked.filter((id) => !removedIds.has(id));
    if (surviving.length === 0) {
      continue;
    }
    next.push({
      ...item,
      source: 'chat',
      sessionIds: surviving,
      sessionId: surviving[surviving.length - 1],
    });
  }
  return next;
}

function areMemoryListsEqual(a: MemoryItem[], b: MemoryItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.id !== right.id ||
      left.fact !== right.fact ||
      left.source !== right.source ||
      left.sessionId !== right.sessionId
    ) {
      return false;
    }
    const leftIds = left.sessionIds || [];
    const rightIds = right.sessionIds || [];
    if (leftIds.length !== rightIds.length) return false;
    for (let j = 0; j < leftIds.length; j += 1) {
      if (leftIds[j] !== rightIds[j]) return false;
    }
  }
  return true;
}

function isAdminSettingsPath(): boolean {
  if (typeof window === 'undefined') return false;
  const normalized = window.location.pathname.replace(/\/+$/, '');
  return normalized === '/admin/settings';
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function createEmptySession(): ChatSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Design Session',
    messages: [],
    updatedAt: Date.now(),
  };
}

function deriveTitle(text: string, hasImages: boolean): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return hasImages ? 'Photo Design Review' : 'New Design Session';
  }
  return clean.length > 44 ? `${clean.slice(0, 44)}...` : clean;
}

const DEFAULT_USER: UserProfile = {
  name: 'Guest Session',
  email: '',
  specialty: 'Architecture & Design',
  isSignedIn: false,
  planTier: 'free',
  isVip: false,
};

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const saved = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s) => ({
            ...s,
            messages: Array.isArray(s.messages)
              ? s.messages.map((m) => {
                  if (m.role === 'assistant' && isRawHtmlPayload(m.content || '')) {
                    return {
                      ...m,
                      content: extractReadableHtmlError(m.content || ''),
                      isError: true,
                      isGeneratingImage: false,
                      isGeneratingVideo: false,
                      renderStatus: undefined,
                    };
                  }
                  if (m.role === 'assistant' && (m.isGeneratingImage || m.isGeneratingVideo)) {
                    const hasMedia =
                      (m.generatedImages && m.generatedImages.length > 0) ||
                      Boolean(m.generatedVideo);
                    return {
                      ...m,
                      isGeneratingImage: false,
                      isGeneratingVideo: false,
                      renderStatus: undefined,
                      content:
                        m.content ||
                        (hasMedia
                          ? 'Generated visual.'
                          : 'Image generation was interrupted. Tap Retry to try again.'),
                      isError: hasMedia ? m.isError : true,
                    };
                  }
                  if (m.isError) {
                    return { ...m, content: sanitizeErrorMessage(m.content) };
                  }
                  return m;
                })
              : [],
          }));
        }
      }
    } catch {
      // Ignore storage read error
    }
    return [createEmptySession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      const savedActive = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
      if (savedActive && sessions.some((s) => s.id === savedActive)) {
        return savedActive;
      }
    } catch {
      // Ignore storage read error
    }
    return sessions[0]?.id || '';
  });

  const [user, setUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(USER_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_USER, ...(JSON.parse(saved) as Partial<UserProfile>) };
      }
    } catch {
      // Ignore storage read error
    }
    return DEFAULT_USER;
  });

  const [memories, setMemories] = useState<MemoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as MemoryItem[];
        if (Array.isArray(parsed)) {
          return reconcileMemoriesWithSessions(parsed, sessions, user);
        }
      }
    } catch {
      // Ignore storage read error
    }
    return [];
  });

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminSettingsPath());
  const [showVipRedeemInput, setShowVipRedeemInput] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(false);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [isImagesOpen, setIsImagesOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // Ignore storage read error
    }
    return 'dark';
  });
  const [isStreaming, setIsStreaming] = useState(false);
  const [usageLog, setUsageLog] = useState<UsageLog>(() => loadOrSeedUsageLog(sessions));
  const [limitAlert, setLimitAlert] = useState<RateLimitAlert | null>(null);
  const [assistantMode, setAssistantMode] = useState<AssistantMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'arch' || saved === 'general' || saved === 'teacher') {
        return saved;
      }
    } catch {
      // Ignore storage read error
    }
    return 'general';
  });
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const hydratedCloudUidRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');
  const lastSessionIdRef = useRef<string>('');

  useEffect(() => {
    const onPopState = () => setIsAdminRoute(isAdminSettingsPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    fetch('/api/public-config')
      .then(async (res) => {
        if (!res.ok) return null;
        const parsed = await safeReadJson<{ showVipRedeemInput?: boolean }>(res);
        return parsed.ok ? parsed.data : null;
      })
      .then((data) => {
        if (data && typeof data.showVipRedeemInput === 'boolean') {
          setShowVipRedeemInput(data.showVipRedeemInput);
        }
      })
      .catch(() => {
        // Keep default hidden state
      });
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionsRef = useRef<ChatSession[]>(sessions);
  sessionsRef.current = sessions;
  const deletedSessionIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    void hydrateSessionsFromStorage(sessionsRef.current).then(({ sessions: hydrated, changed }) => {
      if (!cancelled && changed) {
        setSessions(hydrated);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isStreaming) return;
    let cancelled = false;
    const snapshot = sessions;

    const persist = async () => {
      let toWrite = snapshot;
      try {
        toWrite = await dehydrateSessionsForStorage(snapshot);
      } catch {
        toWrite = snapshot;
      }
      if (cancelled) return;

      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(toWrite));
      } catch {
        try {
          const compactImages = toWrite.map((s) => ({
            ...s,
            messages: s.messages.map((m) => ({
              ...m,
              images: m.images?.map((img) => ({ ...img, data: '', previewUrl: '' })),
              generatedVideo: m.generatedVideo
                ? { ...m.generatedVideo, referencePreviewUrl: undefined }
                : undefined,
            })),
          }));
          localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(compactImages));
        } catch {
          try {
            const textOnly = toWrite.map((s) => ({
              ...s,
              messages: s.messages.map((m) => ({
                ...m,
                images: m.images?.map((img) => ({ ...img, data: '', previewUrl: '' })),
                generatedImages: undefined,
                generatedVideo: m.generatedVideo
                  ? { ...m.generatedVideo, referencePreviewUrl: undefined }
                  : undefined,
              })),
            }));
            localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(textOnly));
          } catch {
            // Ignore storage quota overflow
          }
        }
      }
    };

    void persist();
    return () => {
      cancelled = true;
    };
  }, [sessions, isStreaming]);

  useEffect(() => {
    try {
      if (activeSessionId) {
        localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, activeSessionId);
      }
    } catch {
      // Ignore storage write error
    }
  }, [activeSessionId]);

  useEffect(() => {
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // Ignore storage write error
    }
  }, [user]);

  useEffect(() => {
    setMemories((prev) => {
      const pruned = reconcileMemoriesWithSessions(prev, sessions, user);
      return areMemoryListsEqual(prev, pruned) ? prev : pruned;
    });
  }, [sessions, user]);

  useEffect(() => {
    try {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memories));
    } catch {
      // Ignore storage write error
    }
  }, [memories]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, assistantMode);
    } catch {
      // Ignore storage write error
    }
  }, [assistantMode]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write error
    }
  }, [theme]);

  useEffect(() => {
    saveUsageLog(pruneUsageLog(usageLog));
  }, [usageLog]);

  useEffect(() => {
    if (isUnlimitedUser(user)) {
      setLimitAlert(null);
    }
  }, [user]);

  const recordUsage = useCallback((textCount: number, imageCount: number) => {
    if (textCount <= 0 && imageCount <= 0) return;
    const now = Date.now();
    setUsageLog((prev) => {
      const pruned = pruneUsageLog(prev, now);
      const addedTexts = textCount > 0 ? Array.from({ length: textCount }, () => now) : [];
      const addedImages = imageCount > 0 ? Array.from({ length: imageCount }, () => now) : [];
      return {
        textTimestamps: [...pruned.textTimestamps, ...addedTexts],
        imageTimestamps: [...pruned.imageTimestamps, ...addedImages],
      };
    });
  }, []);

  const refundUsage = useCallback((textCount: number, imageCount: number) => {
    if (textCount <= 0 && imageCount <= 0) return;
    setUsageLog((prev) => ({
      textTimestamps:
        textCount > 0
          ? prev.textTimestamps.slice(0, Math.max(0, prev.textTimestamps.length - textCount))
          : prev.textTimestamps,
      imageTimestamps:
        imageCount > 0
          ? prev.imageTimestamps.slice(0, Math.max(0, prev.imageTimestamps.length - imageCount))
          : prev.imageTimestamps,
    }));
  }, []);

  const effectivePlanTier: PlanTierId = user.isVip ? 'advanced' : user.planTier;

  const activeMemories = useMemo(
    () => reconcileMemoriesWithSessions(memories, sessions, user),
    [memories, sessions, user]
  );

  const sessionTitlesById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sessions) {
      map[s.id] = s.title;
    }
    return map;
  }, [sessions]);

  const mergeMemoryFacts = useCallback(
    (
      incoming: Array<{ fact: string; category: MemoryCategory }>,
      options?: { sessionId?: string; source?: MemorySource }
    ) => {
      if (incoming.length === 0) return;
      const source: MemorySource = options?.source || (options?.sessionId ? 'chat' : 'manual');
      const sessionId = options?.sessionId?.trim();

      if (source === 'chat') {
        if (!sessionId || deletedSessionIdsRef.current.has(sessionId)) {
          return;
        }
      }

      setMemories((prev) => {
        const next = [...prev];
        for (const entry of incoming) {
          const clean = entry.fact.trim();
          if (!clean) continue;
          const lower = clean.toLowerCase();
          const isNameUpdate = lower.startsWith('name:');
          const existingIdx = next.findIndex((item) =>
            isNameUpdate
              ? item.fact.toLowerCase().startsWith('name:') &&
                (source !== 'chat' || item.source === 'chat' || !item.source)
              : item.fact.toLowerCase() === lower
          );

          if (existingIdx >= 0) {
            const existing = next[existingIdx];
            if (source === 'chat' && sessionId) {
              const isSameFact = existing.fact.toLowerCase() === lower;
              if (existing.source === 'manual' || existing.source === 'profile') {
                // Keep manual/profile provenance if user explicitly saved the identical fact
                next[existingIdx] = {
                  ...existing,
                  fact: clean,
                  category: entry.category,
                  updatedAt: Date.now(),
                };
              } else {
                const updatedIds = isSameFact
                  ? Array.from(new Set([...getMemorySessionIds(existing), sessionId]))
                  : [sessionId];
                next[existingIdx] = {
                  ...existing,
                  fact: clean,
                  category: entry.category,
                  source: 'chat',
                  sessionIds: updatedIds,
                  sessionId,
                  updatedAt: Date.now(),
                };
              }
            } else {
              next[existingIdx] = {
                ...existing,
                fact: clean,
                category: entry.category,
                source,
                sessionId: undefined,
                sessionIds: undefined,
                updatedAt: Date.now(),
              };
            }
          } else {
            next.unshift({
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              fact: clean,
              category: entry.category,
              source,
              ...(source === 'chat' && sessionId
                ? { sessionId, sessionIds: [sessionId] }
                : {}),
              updatedAt: Date.now(),
            });
          }
        }
        return next.slice(0, 25);
      });
    },
    []
  );

  const extractAndSaveMemories = useCallback(
    async (userMessageText: string, sessionId: string) => {
      if (!sessionId || deletedSessionIdsRef.current.has(sessionId)) return;

      const instant = extractInstantLocalFacts(userMessageText);
      if (instant.length > 0) {
        mergeMemoryFacts(instant, { sessionId, source: 'chat' });
      }

      if (userMessageText.trim().length < 8) return;

      try {
        const resp = await fetch('/api/memory/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: userMessageText,
            existingMemories: activeMemories.map((m) => m.fact),
          }),
        });
        if (!resp.ok) return;
        const parsed = await safeReadJson<{
          facts?: Array<{ fact: string; category: MemoryCategory }>;
        }>(resp);
        if (!parsed.ok) return;
        const data = parsed.data;
        // Guard against race condition where the user deleted or cleared this chat mid-request
        if (
          deletedSessionIdsRef.current.has(sessionId) ||
          !sessionsRef.current.some(
            (s) => s.id === sessionId && s.messages.some((m) => m.role === 'user')
          )
        ) {
          return;
        }
        if (Array.isArray(data.facts) && data.facts.length > 0) {
          mergeMemoryFacts(data.facts, { sessionId, source: 'chat' });
        }
      } catch {
        // Non-blocking background extraction
      }
    },
    [activeMemories, mergeMemoryFacts]
  );

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

  const totalImageCount = useMemo(() => {
    let count = 0;
    for (const session of sessions) {
      for (const msg of session.messages) {
        if (msg.generatedImages) {
          for (const g of msg.generatedImages) {
            if (g.dataUrl) count += 1;
          }
        }
        if (msg.images) {
          for (const img of msg.images) {
            if (img.previewUrl) count += 1;
          }
        }
      }
    }
    return count;
  }, [sessions]);

  const streamAssistantReply = useCallback(
    async (
      targetSessionId: string,
      historyForApi: ChatMessage[],
      assistantMsgId: string,
      modeOverride?: AssistantMode
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      try {
        const payloadMessages = historyForApi
          .filter((m) => !m.isError)
          .map((m) => ({
            role: m.role,
            content: m.content,
            images: m.images
              ?.filter((img) => Boolean(img.data) && !img.data.startsWith('idb://'))
              .map((img) => ({
                mimeType: img.mimeType,
                data: img.data,
              })),
          }));

        const requestBody = JSON.stringify({
          messages: payloadMessages,
          planTier: effectivePlanTier,
          mode: modeOverride || assistantMode,
          memories: activeMemories.map((m) => m.fact),
        });

        let response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: controller.signal,
        });

        // Retry once silently only on true gateway hiccups (502/504) or proxy HTML pages
        if (
          !controller.signal.aborted &&
          (isHtmlResponse(response) || isGatewayStatus(response.status))
        ) {
          await sleepWithAbort(600, controller.signal);
          response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
            signal: controller.signal,
          });
        }

        if (isHtmlResponse(response)) {
          const htmlBody = await response.text().catch(() => '');
          throw new Error(
            extractReadableHtmlError(htmlBody, response.status, response.statusText)
          );
        }

        if (!response.ok || !response.body) {
          const { message: errText, data: errData } = await formatResponseError(response);
          if (response.status === 429 && errData?.limitType) {
            setLimitAlert({
              type: errData.limitType === 'image' ? 'image' : 'text',
              message: errText,
              resetAt: typeof errData.resetAt === 'number' ? errData.resetAt : null,
            });
          }
          throw new Error(errText);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let rawBuffer = '';
        let displayedText = '';
        let receivedAnyText = false;
        const wordQueue: string[] = [];
        let streamEnded = false;
        let streamError: Error | null = null;
        let timerId: number | null = null;

        const commitDisplayedText = () => {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: displayedText } : m
                    ),
                  }
                : s
            )
          );
        };

        const flushNextWords = () => {
          timerId = null;
          if (controller.signal.aborted || wordQueue.length === 0) {
            return;
          }
          const batchSize =
            wordQueue.length > 28
              ? Math.ceil(wordQueue.length / 7)
              : wordQueue.length > 12
              ? 2
              : 1;
          displayedText += wordQueue.splice(0, batchSize).join('');
          commitDisplayedText();

          if (wordQueue.length > 0 && !controller.signal.aborted) {
            timerId = window.setTimeout(flushNextWords, 10);
          }
        };

        const enqueueChunkText = (chunkText: string) => {
          if (!chunkText) return;
          receivedAnyText = true;
          const tokens = chunkText.match(/\S+\s*|\s+/g);
          if (!tokens || tokens.length <= 1) {
            if (wordQueue.length === 0) {
              displayedText += chunkText;
              commitDisplayedText();
              return;
            }
            wordQueue.push(chunkText);
          } else {
            if (!displayedText && wordQueue.length === 0) {
              displayedText = tokens[0];
              commitDisplayedText();
              if (tokens.length > 1) {
                wordQueue.push(...tokens.slice(1));
              }
            } else {
              wordQueue.push(...tokens);
            }
          }

          if (wordQueue.length > 0 && timerId === null && !controller.signal.aborted) {
            timerId = window.setTimeout(flushNextWords, 10);
          }
        };

        const handleDecodedChunk = (decoded: string) => {
          rawBuffer += decoded;
          if (!receivedAnyText && isRawHtmlPayload(rawBuffer)) {
            throw new Error(extractReadableHtmlError(rawBuffer, response.status, response.statusText));
          }
          const errorMarker = '__NEXA_STREAM_ERROR__:';
          const markerIdx = rawBuffer.indexOf(errorMarker);
          if (markerIdx !== -1) {
            const msg = sanitizeErrorMessage(
              rawBuffer.slice(markerIdx + errorMarker.length).trim(),
              'Stream interrupted unexpectedly.'
            );
            throw new Error(msg);
          }
          // Hold back a potential partial marker suffix only if the tail starts with '__NEXA'
          const safeBoundary = rawBuffer.lastIndexOf('__NEXA');
          if (safeBoundary !== -1 && rawBuffer.length - safeBoundary < errorMarker.length + 2) {
            const safePart = rawBuffer.slice(0, safeBoundary);
            rawBuffer = rawBuffer.slice(safeBoundary);
            if (safePart) enqueueChunkText(safePart);
          } else {
            const safePart = rawBuffer;
            rawBuffer = '';
            enqueueChunkText(safePart);
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              const tail = decoder.decode();
              if (tail) {
                handleDecodedChunk(tail);
              }
              if (rawBuffer) {
                const leftover = rawBuffer;
                rawBuffer = '';
                enqueueChunkText(leftover);
              }
              streamEnded = true;
              break;
            }

            const chunkText = decoder.decode(value, { stream: true });
            if (chunkText) {
              handleDecodedChunk(chunkText);
            }
          }
        } catch (readErr) {
          streamError =
            readErr instanceof Error ? readErr : new Error('Stream interrupted unexpectedly.');
        }

        if (streamEnded && !streamError && !controller.signal.aborted && wordQueue.length > 0) {
          await new Promise<void>((resolve) => {
            const waitFinish = () => {
              if (controller.signal.aborted || wordQueue.length === 0) {
                resolve();
                return;
              }
              window.setTimeout(waitFinish, 20);
            };
            window.setTimeout(waitFinish, 20);
          });
        }

        if (timerId !== null) {
          window.clearTimeout(timerId);
        }

        if (streamError) {
          throw streamError;
        }

        if (!receivedAnyText && !controller.signal.aborted) {
          throw new Error('No response was returned from the AI service. Please verify your API key and try again.');
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const message = sanitizeErrorMessage(
          err,
          'Unable to reach Nexa Arch AI right now.'
        );
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: message, isError: true }
                      : m
                  ),
                }
              : s
          )
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [assistantMode, effectivePlanTier, activeMemories]
  );

  const generateImageReply = useCallback(
    async (
      targetSessionId: string,
      prompt: string,
      images: AttachmentImage[],
      assistantMsgId: string,
      imageOptions?: {
        aspectRatio?: ImageAspectRatio;
        modeOverride?: AssistantMode;
      }
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      const IMAGE_GEN_TIMEOUT_MS = 85_000;
      const startedAt = Date.now();
      const deadline = startedAt + IMAGE_GEN_TIMEOUT_MS;
      const chosenRatio: ImageAspectRatio = imageOptions?.aspectRatio || '1:1';
      const chosenMode: AssistantMode = imageOptions?.modeOverride || assistantMode;
      const imageSlotCost = 1 + images.length;

      let activeJobId: string | null = null;
      let timedOut = false;
      let didCompleteImage = false;
      let shouldRefundQuota = false;

      const cancelServerImageJob = (jobId: string | null) => {
        if (!jobId) return;
        try {
          void fetch(`/api/image-job/${encodeURIComponent(jobId)}`, {
            method: 'DELETE',
            keepalive: true,
          }).catch(() => {});
        } catch {
          // Best-effort cancellation
        }
      };

      const updateRenderStatus = (statusText: string) => {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, isGeneratingImage: true, renderStatus: statusText }
                      : m
                  ),
                }
              : s
          )
        );
      };

      const timeoutController = new AbortController();
      const onUserAbort = () => {
        timeoutController.abort();
        cancelServerImageJob(activeJobId);
      };
      controller.signal.addEventListener('abort', onUserAbort, { once: true });

      const deadlineTimer = window.setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
        cancelServerImageJob(activeJobId);
      }, IMAGE_GEN_TIMEOUT_MS);

      const countdownInterval = window.setInterval(() => {
        if (controller.signal.aborted || timedOut || didCompleteImage) return;
        const elapsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        if (activeJobId) {
          updateRenderStatus(`Rendering HD visual… (${elapsed}s)`);
        }
      }, 1000);

      try {
        updateRenderStatus('Preparing HD prompt & checking fast GPU…');

        const response = await fetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            aspectRatio: chosenRatio,
            mode: chosenMode,
            images: images
              .map((img) => {
                const rawData =
                  img.data ||
                  (img.previewUrl?.includes(',') ? img.previewUrl.split(',')[1] : '');
                return rawData
                  ? { mimeType: img.mimeType || 'image/png', data: rawData }
                  : null;
              })
              .filter((x): x is { mimeType: string; data: string } => Boolean(x)),
            memories: activeMemories.map((m) => m.fact),
            planTier: effectivePlanTier,
          }),
          signal: timeoutController.signal,
        });

        const parsed = await safeReadJson<{
          error?: string;
          limitType?: 'text' | 'image';
          resetAt?: number;
          refused?: boolean;
          enhancedPrompt?: string;
          inlineImage?: { dataUrl?: string; mimeType?: string };
          jobId?: string;
          text?: string;
        }>(response);

        if (!parsed.ok) {
          shouldRefundQuota = true;
          throw new Error(parsed.error);
        }
        const data = parsed.data;

        if (!response.ok || data.error) {
          const errMessage = sanitizeErrorMessage(
            data.error,
            'Unable to generate image right now. Please try again.'
          );
          if (response.status === 429) {
            setLimitAlert({
              type: data.limitType === 'text' ? 'text' : 'image',
              message: errMessage,
              resetAt: typeof data.resetAt === 'number' ? data.resetAt : null,
            });
          } else {
            shouldRefundQuota = true;
          }
          throw new Error(errMessage);
        }

        if (data.refused) {
          refundUsage(0, imageSlotCost);
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isGeneratingImage: false,
                            renderStatus: undefined,
                            content:
                              data.text ||
                              "I'm sorry, I can't help with that request. Feel free to rephrase it or ask me about something else — I'd be happy to help.",
                          }
                        : m
                    ),
                  }
                : s
            )
          );
          return;
        }

        const enhancedPrompt = data.enhancedPrompt || prompt;

        // Instant completion when Gemini Native or ZeroGPU returned an inline image
        if (data.inlineImage?.dataUrl) {
          const renderedImages: GeneratedImage[] = [
            {
              id: `gen-${Date.now()}-0`,
              mimeType: data.inlineImage.mimeType || 'image/png',
              dataUrl: data.inlineImage.dataUrl,
              prompt: enhancedPrompt,
              aspectRatio: chosenRatio,
            },
          ];
          didCompleteImage = true;
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isGeneratingImage: false,
                            renderStatus: undefined,
                            content: data.text || 'Generated AI image.',
                            generatedImages: renderedImages,
                          }
                        : m
                    ),
                  }
                : s
            )
          );
          return;
        }

        if (!data.jobId) {
          shouldRefundQuota = true;
          throw new Error('Image render service could not start a render job. Please tap Retry.');
        }

        activeJobId = data.jobId;
        updateRenderStatus('Rendering HD visual on free AI workers… (3s)');

        let finalImage: { dataUrl?: string; mimeType?: string } | null = null;
        let consecutivePollErrors = 0;

        while (!finalImage) {
          if (controller.signal.aborted) return;
          const remainingMs = deadline - Date.now();
          if (timedOut || remainingMs <= 700) {
            timedOut = true;
            shouldRefundQuota = true;
            throw new Error('IMAGE_GEN_TIMEOUT');
          }

          await sleepWithAbort(
            Math.min(1600, Math.max(300, remainingMs - 500)),
            timeoutController.signal
          );
          if (controller.signal.aborted) return;
          if (timedOut || Date.now() >= deadline) {
            timedOut = true;
            shouldRefundQuota = true;
            throw new Error('IMAGE_GEN_TIMEOUT');
          }

          const statusResp = await fetch(
            `/api/image-job/status/${encodeURIComponent(activeJobId)}`,
            { signal: timeoutController.signal }
          );

          const parsedStatus = await safeReadJson<{
            status?: 'pending' | 'done' | 'error' | 'cancelled';
            stage?: string;
            image?: { dataUrl?: string; mimeType?: string };
            error?: string;
          }>(statusResp);

          if (!statusResp.ok || !parsedStatus.ok) {
            consecutivePollErrors += 1;
            if (consecutivePollErrors <= 2 && Date.now() + 2500 < deadline) {
              continue;
            }
            shouldRefundQuota = true;
            throw new Error(
              parsedStatus.ok
                ? `Render status check failed (HTTP ${statusResp.status}).`
                : parsedStatus.error
            );
          }

          consecutivePollErrors = 0;
          const jobState = parsedStatus.data;

          if (jobState.status === 'done' && jobState.image?.dataUrl) {
            finalImage = jobState.image;
            break;
          }

          if (jobState.status === 'error') {
            shouldRefundQuota = true;
            throw new Error(
              jobState.error ||
                'Free image render workers are currently busy. Your image credit was refunded — tap Retry to try again!'
            );
          }

          if (jobState.status === 'cancelled') {
            return;
          }

          const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          updateRenderStatus(`Rendering HD visual… (${elapsedSec}s)`);
        }

        const renderedImages: GeneratedImage[] = [
          {
            id: `gen-${Date.now()}-0`,
            mimeType: finalImage.mimeType || 'image/webp',
            dataUrl: finalImage.dataUrl!,
            prompt: enhancedPrompt,
            aspectRatio: chosenRatio,
          },
        ];

        didCompleteImage = true;
        activeJobId = null;

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isGeneratingImage: false,
                          renderStatus: undefined,
                          content: data.text || 'Generated AI image.',
                          generatedImages: renderedImages,
                        }
                      : m
                  ),
                }
              : s
          )
        );
      } catch (err) {
        if (controller.signal.aborted && !timedOut) {
          cancelServerImageJob(activeJobId);
          refundUsage(0, imageSlotCost);
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isGeneratingImage: false,
                            renderStatus: undefined,
                            content: m.content || 'Image generation stopped.',
                          }
                        : m
                    ),
                  }
                : s
            )
          );
          return;
        }

        cancelServerImageJob(activeJobId);
        const isTimeout =
          timedOut || (err instanceof Error && err.message === 'IMAGE_GEN_TIMEOUT');
        if (isTimeout || shouldRefundQuota) {
          refundUsage(0, imageSlotCost);
        }

        const message = isTimeout
          ? 'Image generation timed out because free render workers are currently busy. Your image credit was refunded — tap Retry to try again!'
          : sanitizeErrorMessage(
              err instanceof Error ? err.message : undefined,
              'Unable to generate image right now. Please tap Retry.'
            );

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isGeneratingImage: false,
                          renderStatus: undefined,
                          content: message,
                          isError: true,
                        }
                      : m
                  ),
                }
              : s
          )
        );
      } finally {
        window.clearTimeout(deadlineTimer);
        window.clearInterval(countdownInterval);
        controller.signal.removeEventListener('abort', onUserAbort);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [assistantMode, effectivePlanTier, activeMemories, refundUsage]
  );

  const renderVideoKeyframeInBackground = useCallback(
    async (
      targetSessionId: string,
      assistantMsgId: string,
      visualPrompt: string,
      aspectRatio: '16:9' | '9:16' | '1:1'
    ) => {
      const patchVideo = (patch: Partial<GeneratedVideo>) => {
        if (deletedSessionIdsRef.current.has(targetSessionId)) return;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId && m.generatedVideo
                      ? {
                          ...m,
                          generatedVideo: {
                            ...m.generatedVideo,
                            ...patch,
                          },
                        }
                      : m
                  ),
                }
              : s
          )
        );
      };

      try {
        const cleanPrompt = visualPrompt.replace(/\s+/g, ' ').trim().slice(0, 700);
        if (!cleanPrompt) {
          patchVideo({ isRenderingKeyframe: false });
          return;
        }

        const submitResp = await fetch('/api/horde/async', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            aspectRatio,
          }),
        });
        const parsedSubmit = await safeReadJson<{ id?: string }>(submitResp);
        const jobId = parsedSubmit.ok ? parsedSubmit.data.id : undefined;
        if (!submitResp.ok || !jobId) {
          patchVideo({ isRenderingKeyframe: false });
          return;
        }

        let isDone = false;
        for (let attempt = 0; attempt < 36; attempt += 1) {
          if (deletedSessionIdsRef.current.has(targetSessionId)) return;
          await new Promise((resolve) => window.setTimeout(resolve, 2500));
          if (deletedSessionIdsRef.current.has(targetSessionId)) return;

          const checkResp = await fetch(`/api/horde/check/${encodeURIComponent(jobId)}`);
          if (!checkResp.ok) continue;
          const parsedCheck = await safeReadJson<{
            done?: boolean;
            faulted?: boolean;
            is_possible?: boolean;
          }>(checkResp);
          if (!parsedCheck.ok) continue;
          if (parsedCheck.data.faulted || parsedCheck.data.is_possible === false) {
            patchVideo({ isRenderingKeyframe: false });
            return;
          }
          if (parsedCheck.data.done) {
            isDone = true;
            break;
          }
        }

        if (!isDone || deletedSessionIdsRef.current.has(targetSessionId)) {
          patchVideo({ isRenderingKeyframe: false });
          return;
        }

        const statusResp = await fetch(`/api/horde/status/${encodeURIComponent(jobId)}`);
        if (!statusResp.ok) {
          patchVideo({ isRenderingKeyframe: false });
          return;
        }
        const parsedStatus = await safeReadJson<{
          generations?: Array<{ img?: string }>;
        }>(statusResp);
        const rawImg = parsedStatus.ok ? parsedStatus.data.generations?.[0]?.img || '' : '';
        if (!rawImg) {
          patchVideo({ isRenderingKeyframe: false });
          return;
        }

        const finalSrc =
          rawImg.startsWith('http://') ||
          rawImg.startsWith('https://') ||
          rawImg.startsWith('data:') ||
          rawImg.startsWith('/')
            ? rawImg
            : `data:image/webp;base64,${rawImg}`;

        patchVideo({
          referencePreviewUrl: finalSrc,
          isRenderingKeyframe: false,
        });
      } catch {
        patchVideo({ isRenderingKeyframe: false });
      }
    },
    []
  );

  const generateVideoReply = useCallback(
    async (
      targetSessionId: string,
      prompt: string,
      images: AttachmentImage[],
      assistantMsgId: string,
      videoOptions?: {
        aspectRatio: '16:9' | '9:16' | '1:1';
        durationSeconds: 4 | 6 | 8;
        modeOverride?: AssistantMode;
      }
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      try {
        const response = await fetch('/api/generate-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            aspectRatio: videoOptions?.aspectRatio || '16:9',
            durationSeconds: videoOptions?.durationSeconds || 6,
            mode: videoOptions?.modeOverride || assistantMode,
            images: images.map((img) => ({ mimeType: img.mimeType, data: img.data })),
            memories: activeMemories.map((m) => m.fact),
            planTier: effectivePlanTier,
          }),
          signal: controller.signal,
        });

        const parsed = await safeReadJson<{
          error?: string;
          limitType?: 'text' | 'image';
          resetAt?: number;
          refused?: boolean;
          video?: GeneratedVideo;
          text?: string;
        }>(response);
        if (!parsed.ok) {
          throw new Error(parsed.error);
        }
        const data = parsed.data;

        if (!response.ok || data.error) {
          const errMessage = sanitizeErrorMessage(
            data.error,
            `Video generation failed (status ${response.status}).`
          );
          if (response.status === 429) {
            setLimitAlert({
              type: data.limitType === 'text' ? 'text' : 'image',
              message: errMessage,
              resetAt: typeof data.resetAt === 'number' ? data.resetAt : null,
            });
          }
          throw new Error(errMessage);
        }

        if (data.refused) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isGeneratingVideo: false,
                            content:
                              data.text ||
                              "I'm sorry, I can't help with that request. Feel free to rephrase it or ask me about something else — I'd be happy to help.",
                          }
                        : m
                    ),
                  }
                : s
            )
          );
          return;
        }

        if (!data.video) {
          throw new Error('Video preview service returned an empty response. Please try again.');
        }

        const needsBackgroundKeyframe = !images[0]?.previewUrl && !data.video.videoUrl;
        const preparedVideo: GeneratedVideo = {
          ...data.video,
          referencePreviewUrl: images[0]?.previewUrl || undefined,
          isRenderingKeyframe: needsBackgroundKeyframe || undefined,
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isGeneratingVideo: false,
                          generatedVideo: preparedVideo,
                          content:
                            data.text ||
                            `**Video Concept Preview:** ${preparedVideo.title} (${preparedVideo.durationSeconds}s · ${preparedVideo.aspectRatio})`,
                        }
                      : m
                  ),
                }
              : s
          )
        );

        if (needsBackgroundKeyframe) {
          void renderVideoKeyframeInBackground(
            targetSessionId,
            assistantMsgId,
            preparedVideo.enhancedPrompt || prompt,
            preparedVideo.aspectRatio || videoOptions?.aspectRatio || '16:9'
          );
        }
      } catch (err) {
        if (controller.signal.aborted) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, isGeneratingVideo: false } : m
                    ),
                  }
                : s
            )
          );
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to generate video preview right now.';
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isGeneratingVideo: false,
                          content: message,
                          isError: true,
                        }
                      : m
                  ),
                }
              : s
          )
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [assistantMode, effectivePlanTier, activeMemories, renderVideoKeyframeInBackground]
  );

  const checkClientQuota = useCallback(
    (textCost: number, imageCost: number): boolean => {
      const now = Date.now();
      const quota = computeUsageQuota(usageLog, user, now);
      if (quota.isUnlimited) return true;

      if (imageCost > 0 && quota.image.used + imageCost > (quota.image.limit ?? FREE_IMAGE_LIMIT)) {
        const remaining = quota.image.remaining ?? 0;
        const message =
          remaining === 0
            ? `You've used all ${FREE_IMAGE_LIMIT} free image generations & uploads for this 12-hour window.`
            : `This request uses ${imageCost} image slots, and you have ${remaining} left in your 12-hour window.`;
        setLimitAlert({
          type: 'image',
          message,
          resetAt: quota.image.resetAt,
        });
        return false;
      }

      if (textCost > 0 && quota.text.used + textCost > (quota.text.limit ?? FREE_TEXT_LIMIT)) {
        setLimitAlert({
          type: 'text',
          message: `You've reached your limit of ${FREE_TEXT_LIMIT} free messages for this 12-hour window.`,
          resetAt: quota.text.resetAt,
        });
        return false;
      }

      return true;
    },
    [usageLog, user]
  );

  const handleSendMessage = useCallback(
    (text: string, images: AttachmentImage[], options?: SendMessageOptions): boolean => {
      if (!activeSession) return false;

      const isVideoRequest = Boolean(options?.generateVideoMode);
      const detectedImage =
        !isVideoRequest && options?.generateImageMode === undefined
          ? detectImageGenerationIntent(text, { hasAttachments: images.length > 0 })
          : null;
      const isImageRequest =
        !isVideoRequest &&
        (options?.generateImageMode === true || Boolean(detectedImage?.isImageRequest));
      const resolvedImageRatio: ImageAspectRatio =
        options?.imageAspectRatio || detectedImage?.suggestedAspectRatio || '1:1';
      const imageCost = (isImageRequest ? 1 : 0) + images.length;
      const textCost = isImageRequest || isVideoRequest ? 0 : 1;

      if (!checkClientQuota(textCost, imageCost)) {
        return false;
      }

      recordUsage(textCost, imageCost);
      setLimitAlert(null);

      if (options?.modeOverride && options.modeOverride !== assistantMode) {
        setAssistantMode(options.modeOverride);
      }

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `user-${now}`,
        role: 'user',
        content: text,
        images: images.length > 0 ? images : undefined,
        createdAt: now,
      };

      const assistantMsg: ChatMessage = {
        id: `assistant-${now + 1}`,
        role: 'assistant',
        content: '',
        createdAt: now,
        requestKind: isVideoRequest ? 'video' : isImageRequest ? 'image' : 'text',
        requestAspectRatio: isImageRequest ? resolvedImageRatio : undefined,
        isGeneratingImage: isImageRequest || undefined,
        isGeneratingVideo: isVideoRequest || undefined,
      };

      const updatedHistory = [...activeSession.messages, userMsg];
      const nextTitle =
        activeSession.messages.length === 0
          ? deriveTitle(text, images.length > 0)
          : activeSession.title;

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                title: nextTitle,
                updatedAt: now,
                messages: [...updatedHistory, assistantMsg],
              }
            : s
        )
      );

      void extractAndSaveMemories(text, activeSession.id);

      if (isVideoRequest) {
        void generateVideoReply(activeSession.id, text, images, assistantMsg.id, {
          aspectRatio: options?.videoAspectRatio || '16:9',
          durationSeconds: options?.videoDuration || 6,
          modeOverride: options?.modeOverride || assistantMode,
        });
      } else if (isImageRequest) {
        void generateImageReply(activeSession.id, text, images, assistantMsg.id, {
          aspectRatio: resolvedImageRatio,
          modeOverride: options?.modeOverride || assistantMode,
        });
      } else {
        void streamAssistantReply(
          activeSession.id,
          updatedHistory,
          assistantMsg.id,
          options?.modeOverride || assistantMode
        );
      }

      return true;
    },
    [
      activeSession,
      assistantMode,
      checkClientQuota,
      extractAndSaveMemories,
      generateImageReply,
      generateVideoReply,
      recordUsage,
      streamAssistantReply,
    ]
  );

  const handleStopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
  }, []);

  const handleOpenQuickStartCard = useCallback(
    (title: string, greeting: string) => {
      if (!activeSession) return;
      handleStopStreaming();

      const greetingMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: greeting,
        createdAt: Date.now(),
      };

      if (activeSession.messages.length > 0) {
        setMemories((prev) => removeSessionFromMemories(prev, new Set([activeSession.id])));
      }

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                title,
                updatedAt: Date.now(),
                messages: [greetingMsg],
              }
            : s
        )
      );
    },
    [activeSession, handleStopStreaming]
  );

  const handleRetryLast = useCallback(() => {
    if (!activeSession || isStreaming) return;
    const msgs = activeSession.messages;
    if (msgs.length === 0) return;

    const lastMsg = msgs[msgs.length - 1];
    if (lastMsg.role !== 'assistant') return;

    const historyWithoutLast = msgs.slice(0, -1);
    const lastUserMsg = [...historyWithoutLast].reverse().find((m) => m.role === 'user');
    const isVideoRetry = Boolean(
      lastUserMsg && (lastMsg.requestKind === 'video' || lastMsg.generatedVideo)
    );
    const isImageRetry = Boolean(
      !isVideoRetry &&
        lastUserMsg &&
        (lastMsg.requestKind === 'image' ||
          (lastMsg.generatedImages && lastMsg.generatedImages.length > 0))
    );
    const retryImages = lastUserMsg?.images || [];
    const retryImageRatio = lastMsg.requestAspectRatio || '1:1';

    const imageCost = (isImageRetry ? 1 : 0) + retryImages.length;
    const textCost = isImageRetry || isVideoRetry ? 0 : 1;
    if (!checkClientQuota(textCost, imageCost)) {
      return;
    }
    recordUsage(textCost, imageCost);
    setLimitAlert(null);

    const freshAssistantId = `assistant-${Date.now()}`;
    const freshAssistant: ChatMessage = {
      id: freshAssistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      requestKind: isVideoRetry ? 'video' : isImageRetry ? 'image' : 'text',
      requestAspectRatio: isImageRetry ? retryImageRatio : undefined,
      isGeneratingImage: isImageRetry || undefined,
      isGeneratingVideo: isVideoRetry || undefined,
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, messages: [...historyWithoutLast, freshAssistant] }
          : s
      )
    );

    if (isVideoRetry && lastUserMsg) {
      void generateVideoReply(
        activeSession.id,
        lastUserMsg.content,
        retryImages,
        freshAssistantId,
        {
          aspectRatio: lastMsg.generatedVideo?.aspectRatio || '16:9',
          durationSeconds:
            lastMsg.generatedVideo?.durationSeconds === 4 ||
            lastMsg.generatedVideo?.durationSeconds === 8
              ? lastMsg.generatedVideo.durationSeconds
              : 6,
        }
      );
    } else if (isImageRetry && lastUserMsg) {
      void generateImageReply(
        activeSession.id,
        lastUserMsg.content,
        retryImages,
        freshAssistantId,
        { aspectRatio: retryImageRatio }
      );
    } else {
      void streamAssistantReply(activeSession.id, historyWithoutLast, freshAssistantId);
    }
  }, [
    activeSession,
    checkClientQuota,
    generateImageReply,
    generateVideoReply,
    isStreaming,
    recordUsage,
    streamAssistantReply,
  ]);

  const handleNewChat = useCallback(() => {
    handleStopStreaming();
    // If current session is already empty, just keep it active
    if (activeSession && activeSession.messages.length === 0) {
      return;
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  }, [activeSession, handleStopStreaming]);

  const handleBackToHome = useCallback(() => {
    handleStopStreaming();
    setIsAuthOpen(false);
    setIsPricingOpen(false);
    setIsMemoryOpen(false);
    setIsImagesOpen(false);
    setIsSettingsOpen(false);
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return;
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  }, [handleStopStreaming, sessions]);

  const handleClearAllChats = useCallback(() => {
    handleStopStreaming();
    for (const s of sessionsRef.current) {
      deletedSessionIdsRef.current.add(s.id);
    }
    setMemories((prev) =>
      prev.filter((item) => item.source === 'manual' || item.source === 'profile')
    );
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    lastSyncedSignatureRef.current = '';
    void clearAllStoredMedia();
    if (firebaseUser?.uid) {
      void clearAllUserChatsInCloud(firebaseUser.uid).catch((err) => {
        setCloudSyncError(err instanceof Error ? err.message : 'Failed to clear cloud chats.');
      });
    }
  }, [firebaseUser?.uid, handleStopStreaming]);

  const handleSelectSession = useCallback(
    (id: string) => {
      if (id === activeSessionId) return;
      handleStopStreaming();
      setActiveSessionId(id);
    },
    [activeSessionId, handleStopStreaming]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      if (id === activeSessionId) {
        handleStopStreaming();
      }
      deletedSessionIdsRef.current.add(id);
      setMemories((prev) => removeSessionFromMemories(prev, new Set([id])));
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptySession();
          setActiveSessionId(fresh.id);
          void clearAllStoredMedia();
          return [fresh];
        }
        if (id === activeSessionId) {
          setActiveSessionId(remaining[0].id);
        }
        void pruneOrphanedMedia(remaining);
        return remaining;
      });
      if (firebaseUser?.uid) {
        void deleteSessionFromCloud(firebaseUser.uid, id).catch((err) => {
          setCloudSyncError(err instanceof Error ? err.message : 'Failed to delete cloud session.');
        });
      }
    },
    [activeSessionId, firebaseUser?.uid, handleStopStreaming]
  );

  const handleMessageFeedback = useCallback(
    (messageId: string, feedback: 'like' | 'dislike' | null) => {
      if (!activeSession) return;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === messageId ? { ...m, feedback } : m
                ),
              }
            : s
        )
      );
      if (firebaseUser?.uid) {
        void updateMessageFeedbackInCloud(
          firebaseUser.uid,
          activeSession.id,
          messageId,
          feedback
        ).catch(() => {
          // Non-blocking feedback sync
        });
      }
    },
    [activeSession, firebaseUser?.uid]
  );

  const hydrateCloudAccount = useCallback(
    async (fbUser: FirebaseUser) => {
      if (!fbUser?.uid || hydratedCloudUidRef.current === fbUser.uid) return;
      hydratedCloudUidRef.current = fbUser.uid;
      setIsCloudSyncing(true);
      setCloudSyncError(null);
      resetCloudSyncCache();

      try {
        const profile = await ensureCloudUserProfile(fbUser, user.specialty || 'Architecture & Design');
        setUser((prev) => ({
          ...prev,
          uid: fbUser.uid,
          name: profile.name,
          email: profile.email,
          specialty: profile.specialty,
          photoUrl: profile.photoUrl,
          isSignedIn: true,
          cloudSynced: true,
        }));

        const normalizedEmail = profile.email.trim().toLowerCase();
        if (normalizedEmail) {
          fetch('/api/vip/check-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: normalizedEmail }),
          })
            .then(async (resp) => {
              if (!resp.ok) return null;
              const parsed = await safeReadJson<{ isVip?: boolean }>(resp);
              return parsed.ok ? parsed.data : null;
            })
            .then((data: { isVip?: boolean } | null) => {
              if (data?.isVip) {
                setUser((prev) => ({
                  ...prev,
                  planTier: 'advanced',
                  isVip: true,
                }));
              }
            })
            .catch(() => {
              // Non-blocking VIP email verification
            });
        }

        const profileFacts: Array<{ fact: string; category: MemoryCategory }> = [];
        if (profile.name.trim()) {
          profileFacts.push({ fact: `Name: ${profile.name.trim()}`, category: 'profile' });
        }
        if (profile.specialty.trim()) {
          profileFacts.push({ fact: `Focus: ${profile.specialty.trim()}`, category: 'profile' });
        }
        if (profileFacts.length > 0) {
          mergeMemoryFacts(profileFacts, { source: 'profile' });
        }

        const cloudSessions = await loadAllUserSessionsFromCloud(fbUser.uid);
        const cloudIds = new Set(cloudSessions.map((s) => s.id));
        const unsyncedLocal = sessionsRef.current.filter(
          (s) => s.messages.length > 0 && !cloudIds.has(s.id) && !deletedSessionIdsRef.current.has(s.id)
        );

        const merged = [...cloudSessions, ...unsyncedLocal].sort((a, b) => b.updatedAt - a.updatedAt);

        if (merged.length > 0) {
          setSessions(merged);
          setActiveSessionId((curr) =>
            curr && merged.some((s) => s.id === curr) ? curr : merged[0].id
          );
        }

        // Upload any pre-existing non-empty guest sessions from this browser to the user's cloud account
        for (const localSession of unsyncedLocal.slice(0, 10)) {
          await syncSessionToCloud(fbUser.uid, localSession);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to sync with Cloud Firestore.';
        setCloudSyncError(msg.length > 220 ? 'Could not sync with Cloud Firestore right now.' : msg);
        hydratedCloudUidRef.current = null;
      } finally {
        setIsCloudSyncing(false);
      }
    },
    [mergeMemoryFacts, user.specialty]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        void hydrateCloudAccount(fbUser);
      } else {
        hydratedCloudUidRef.current = null;
        resetCloudSyncCache();
        setCloudSyncError(null);
      }
    });
    return unsubscribe;
  }, [hydrateCloudAccount]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || hydratedCloudUidRef.current !== firebaseUser.uid) {
      return;
    }
    if (isStreaming || !activeSession || activeSession.messages.length === 0) return;

    const hasPendingMedia = activeSession.messages.some(
      (m) => m.isGeneratingImage || m.isGeneratingVideo
    );
    if (hasPendingMedia) return;

    const lastMsg = activeSession.messages[activeSession.messages.length - 1];
    const sig = [
      activeSession.id,
      activeSession.title,
      activeSession.messages.length,
      lastMsg?.id || '',
      lastMsg?.content?.length || 0,
      lastMsg?.generatedImages?.length || 0,
      lastMsg?.images?.length || 0,
      lastMsg?.isError ? 'err' : 'ok',
    ].join('|');

    if (sig === lastSyncedSignatureRef.current && lastSessionIdRef.current === activeSession.id) {
      return;
    }

    const sessionSnapshot = activeSession;
    const uidSnapshot = firebaseUser.uid;
    const timer = window.setTimeout(() => {
      setIsCloudSyncing(true);
      void syncSessionToCloud(uidSnapshot, sessionSnapshot)
        .then(() => {
          lastSyncedSignatureRef.current = sig;
          lastSessionIdRef.current = sessionSnapshot.id;
          setCloudSyncError(null);
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
          setCloudSyncError(msg.length > 220 ? 'Cloud sync failed. Check Firestore rules.' : msg);
        })
        .finally(() => {
          setIsCloudSyncing(false);
        });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [activeSession, authReady, firebaseUser?.uid, isStreaming]);

  const handleGoogleAuthenticated = useCallback(
    async (fbUser: FirebaseUser) => {
      setFirebaseUser(fbUser);
      await hydrateCloudAccount(fbUser);
    },
    [hydrateCloudAccount]
  );

  const handleSignOut = async () => {
    handleStopStreaming();
    try {
      await firebaseSignOut(auth);
    } catch {
      // Proceed with local sign-out even if remote sign-out fails
    }
    hydratedCloudUidRef.current = null;
    lastSyncedSignatureRef.current = '';
    lastSessionIdRef.current = '';
    resetCloudSyncCache();
    setFirebaseUser(null);
    setCloudSyncError(null);
    setMemories((prev) => prev.filter((item) => item.source !== 'profile'));
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    void clearAllStoredMedia();
    setUser(DEFAULT_USER);
  };

  const handleSelectPlan = (plan: PlanTierId) => {
    setUser((prev) => ({
      ...prev,
      planTier: plan,
      isVip: plan === 'advanced' ? prev.isVip : false,
    }));
  };

  const handleUnlockVip = useCallback(
    async (codeOrEmail: string): Promise<{ unlocked: boolean; error?: string }> => {
      try {
        const resp = await fetch('/api/vip/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: codeOrEmail.trim() }),
        });
        const parsed = await safeReadJson<{ unlocked?: boolean; error?: string }>(resp);
        if (!parsed.ok) {
          return { unlocked: false, error: parsed.error };
        }
        const data = parsed.data;
        if (resp.ok && data.unlocked) {
          setUser((prev) => ({
            ...prev,
            planTier: 'advanced',
            isVip: true,
          }));
          return { unlocked: true };
        }
        return { unlocked: false, error: sanitizeErrorMessage(data.error, 'Invalid access code.') };
      } catch (err) {
        return {
          unlocked: false,
          error: sanitizeErrorMessage(err, 'Unable to verify access code right now.'),
        };
      }
    },
    []
  );

  const handleSetLocalVip = useCallback((enabled: boolean) => {
    setUser((prev) => ({
      ...prev,
      planTier: enabled ? 'advanced' : 'free',
      isVip: enabled,
    }));
  }, []);

  if (isAdminRoute) {
    return (
      <AdminSettingsPage
        onReturnToApp={() => {
          window.history.pushState({}, '', '/');
          setIsAdminRoute(false);
        }}
        isCurrentSessionVip={Boolean(user.isVip)}
        onSetLocalVip={handleSetLocalVip}
        onPublicConfigChange={setShowVipRedeemInput}
      />
    );
  }

  return (
    <div className="nexa-cyber-grid relative flex h-screen w-screen overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Subtle grid vignette overlay */}
      <div
        className="nexa-grid-vignette pointer-events-none absolute inset-0"
        aria-hidden="true"
      />

      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        sessions={sessions}
        activeSessionId={activeSession?.id || ''}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        user={user}
        memoryCount={activeMemories.length}
        imageCount={totalImageCount}
        onOpenMemory={() => setIsMemoryOpen(true)}
        onOpenImages={() => setIsImagesOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onSignOut={handleSignOut}
        onOpenPricing={() => setIsPricingOpen(true)}
      />

      <ChatWorkspace
        activeSessionId={activeSession?.id || ''}
        isSidebarOpen={isSidebarOpen}
        onOpenSidebar={() => setIsSidebarOpen(true)}
        hasOpenModal={
          isAuthOpen || isPricingOpen || isMemoryOpen || isImagesOpen || isSettingsOpen
        }
        onBackToHome={handleBackToHome}
        assistantMode={assistantMode}
        onChangeMode={setAssistantMode}
        messages={activeSession?.messages || []}
        isStreaming={isStreaming}
        onSendMessage={handleSendMessage}
        onOpenQuickStartCard={handleOpenQuickStartCard}
        onStopStreaming={handleStopStreaming}
        onRetryLast={handleRetryLast}
        onMessageFeedback={handleMessageFeedback}
        user={user}
        usageLog={usageLog}
        limitAlert={limitAlert}
        onDismissLimitAlert={() => setLimitAlert(null)}
        onTriggerLimitAlert={setLimitAlert}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenPricing={() => setIsPricingOpen(true)}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onBackToHome={handleBackToHome}
        onGoogleAuthenticated={handleGoogleAuthenticated}
        currentUser={user}
        isCloudSyncing={isCloudSyncing}
        cloudSyncError={cloudSyncError}
        onSignOut={handleSignOut}
      />

      <PricingModal
        isOpen={isPricingOpen}
        onClose={() => setIsPricingOpen(false)}
        onBackToHome={handleBackToHome}
        currentPlan={user.planTier}
        isVip={Boolean(user.isVip)}
        showVipRedeemInput={showVipRedeemInput}
        onSelectPlan={handleSelectPlan}
        onUnlockVip={handleUnlockVip}
      />

      <MemoryModal
        isOpen={isMemoryOpen}
        onClose={() => setIsMemoryOpen(false)}
        onBackToHome={handleBackToHome}
        memories={activeMemories}
        sessionTitlesById={sessionTitlesById}
        onAddMemory={(fact, category) =>
          mergeMemoryFacts([{ fact, category }], { source: 'manual' })
        }
        onDeleteMemory={(id) =>
          setMemories((prev) => prev.filter((item) => item.id !== id))
        }
        onClearMemories={() => setMemories([])}
      />

      <ImagesGalleryModal
        isOpen={isImagesOpen}
        onClose={() => setIsImagesOpen(false)}
        sessions={sessions}
        onJumpToSession={(sessionId) => {
          handleSelectSession(sessionId);
          setIsImagesOpen(false);
        }}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        theme={theme}
        onChangeTheme={setTheme}
        sessions={sessions}
        usageLog={usageLog}
        memoryCount={activeMemories.length}
        user={user}
        onClearAllChats={handleClearAllChats}
        onOpenPricing={() => {
          setIsSettingsOpen(false);
          setIsPricingOpen(true);
        }}
      />
    </div>
  );
}
