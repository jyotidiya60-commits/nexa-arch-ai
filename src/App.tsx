import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ChatWorkspace } from './components/ChatWorkspace';
import { MemoryModal } from './components/MemoryModal';
import { PricingModal } from './components/PricingModal';
import { Sidebar } from './components/Sidebar';
import type {
  AssistantMode,
  AttachmentImage,
  ChatMessage,
  ChatSession,
  GeneratedImage,
  MemoryCategory,
  MemoryItem,
  PlanTierId,
  UserProfile,
} from './types/chat';

const SESSIONS_STORAGE_KEY = 'nexa_arch_sessions_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'nexa_arch_active_session_v1';
const USER_STORAGE_KEY = 'nexa_arch_user_v1';
const MODE_STORAGE_KEY = 'nexa_arch_mode_v2';
const MEMORY_STORAGE_KEY = 'nexa_arch_memory_v1';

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

const AI_HORDE_BASE_URL = 'https://stablehorde.net/api/v2/generate';
const AI_HORDE_API_KEY = '0000000000';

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

function shouldAutoGenerateImage(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  return (
    /\b(generate|create|render|draw|visualize|make)\s+(an?\s+|me\s+an?\s+)?[\w\s]{0,35}\b(image|photo|picture|render|visual|illustration|concept\s+art|exterior|interior|room|living\s+room|bedroom|kitchen|facade|villa)\b/i.test(
      lower
    )
  );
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
          return parsed;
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
          return parsed;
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
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(false);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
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

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isStreaming) return;
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      try {
        const compactImages = sessions.map((s) => ({
          ...s,
          messages: s.messages.map((m) => ({
            ...m,
            images: m.images?.map((img) => ({ ...img, data: '', previewUrl: '' })),
          })),
        }));
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(compactImages));
      } catch {
        try {
          const textOnly = sessions.map((s) => ({
            ...s,
            messages: s.messages.map((m) => ({
              ...m,
              images: m.images?.map((img) => ({ ...img, data: '', previewUrl: '' })),
              generatedImages: undefined,
            })),
          }));
          localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(textOnly));
        } catch {
          // Ignore storage quota overflow
        }
      }
    }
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

  const mergeMemoryFacts = useCallback(
    (incoming: Array<{ fact: string; category: MemoryCategory }>) => {
      if (incoming.length === 0) return;
      setMemories((prev) => {
        const next = [...prev];
        for (const entry of incoming) {
          const clean = entry.fact.trim();
          if (!clean) continue;
          const lower = clean.toLowerCase();
          const isNameUpdate = lower.startsWith('name:');
          const existingIdx = next.findIndex((item) =>
            isNameUpdate
              ? item.fact.toLowerCase().startsWith('name:')
              : item.fact.toLowerCase() === lower
          );
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              fact: clean,
              category: entry.category,
              updatedAt: Date.now(),
            };
          } else {
            next.unshift({
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              fact: clean,
              category: entry.category,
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
    async (userMessageText: string) => {
      const instant = extractInstantLocalFacts(userMessageText);
      if (instant.length > 0) {
        mergeMemoryFacts(instant);
      }

      if (userMessageText.trim().length < 8) return;

      try {
        const resp = await fetch('/api/memory/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: userMessageText,
            existingMemories: memories.map((m) => m.fact),
          }),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          facts?: Array<{ fact: string; category: MemoryCategory }>;
        };
        if (Array.isArray(data.facts) && data.facts.length > 0) {
          mergeMemoryFacts(data.facts);
        }
      } catch {
        // Non-blocking background extraction
      }
    },
    [memories, mergeMemoryFacts]
  );

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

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
            images: m.images?.map((img) => ({
              mimeType: img.mimeType,
              data: img.data,
            })),
          }));

        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: payloadMessages,
            planTier: user.planTier,
            mode: modeOverride || assistantMode,
            memories: memories.map((m) => m.fact),
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          let errText = `Server returned status ${response.status}`;
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errText = errJson.error;
          } catch {
            // Use default errText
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
            wordQueue.length > 36
              ? Math.ceil(wordQueue.length / 10)
              : wordQueue.length > 14
              ? 2
              : 1;
          displayedText += wordQueue.splice(0, batchSize).join('');
          commitDisplayedText();

          if (wordQueue.length > 0 && !controller.signal.aborted) {
            timerId = window.setTimeout(flushNextWords, 16);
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
            timerId = window.setTimeout(flushNextWords, 16);
          }
        };

        const handleDecodedChunk = (decoded: string) => {
          rawBuffer += decoded;
          const errorMarker = '__NEXA_STREAM_ERROR__:';
          const markerIdx = rawBuffer.indexOf(errorMarker);
          if (markerIdx !== -1) {
            const msg = rawBuffer.slice(markerIdx + errorMarker.length).trim();
            throw new Error(msg || 'Stream interrupted unexpectedly.');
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
        const message =
          err instanceof Error ? err.message : 'Unable to reach Nexa Arch AI right now.';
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
    [assistantMode, memories, user.planTier]
  );

  const generateImageReply = useCallback(
    async (
      targetSessionId: string,
      prompt: string,
      images: AttachmentImage[],
      assistantMsgId: string
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      try {
        const response = await fetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            images: images.map((img) => ({ mimeType: img.mimeType, data: img.data })),
            memories: memories.map((m) => m.fact),
          }),
          signal: controller.signal,
        });

        const data = (await response.json()) as {
          error?: string;
          refused?: boolean;
          enhancedPrompt?: string;
          text?: string;
        };

        if (!response.ok || data.error) {
          throw new Error(data.error || `Image generation failed (status ${response.status}).`);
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
                            content:
                              data.text ||
                              'I cannot respond to inappropriate or vulgar content. Please ask a respectful question.',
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

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, isGeneratingImage: true, renderStatus: 'Submitting design request...' }
                      : m
                  ),
                }
              : s
          )
        );

        const asyncResp = await fetch(`${AI_HORDE_BASE_URL}/async`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: AI_HORDE_API_KEY,
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
          body: JSON.stringify({
            prompt: enhancedPrompt,
            params: {
              width: 512,
              height: 512,
              steps: 20,
            },
            nsfw: false,
          }),
          signal: controller.signal,
        });

        const asyncData = (await asyncResp.json()) as { id?: string; message?: string };
        if (!asyncResp.ok || !asyncData.id) {
          throw new Error(
            asyncData.message || `AI Horde generation request failed (status ${asyncResp.status}).`
          );
        }

        const jobId = asyncData.id;
        let done = false;
        let attempts = 0;
        const maxAttempts = 60;

        while (!done) {
          if (controller.signal.aborted) return;
          attempts += 1;
          if (attempts > maxAttempts) {
            throw new Error('Image rendering timed out in the queue. Please try again.');
          }

          await sleepWithAbort(3000, controller.signal);

          const checkResp = await fetch(`${AI_HORDE_BASE_URL}/check/${jobId}`, {
            headers: {
              apikey: AI_HORDE_API_KEY,
              'Client-Agent': 'NexaArchAI:1.0:web',
            },
            signal: controller.signal,
          });

          if (!checkResp.ok) {
            throw new Error(`Unable to check render progress (status ${checkResp.status}).`);
          }

          const checkData = (await checkResp.json()) as {
            done?: boolean;
            faulted?: boolean;
            is_possible?: boolean;
            wait_time?: number;
            queue_position?: number;
          };

          if (checkData.faulted) {
            throw new Error('The render worker encountered an error. Please try again.');
          }
          if (checkData.is_possible === false) {
            throw new Error('No image render workers are currently available for this request.');
          }

          if (checkData.done) {
            done = true;
            break;
          }

          const statusParts: string[] = [];
          if (typeof checkData.queue_position === 'number' && checkData.queue_position > 0) {
            statusParts.push(`Queue #${checkData.queue_position}`);
          }
          if (typeof checkData.wait_time === 'number' && checkData.wait_time > 0) {
            statusParts.push(`~${checkData.wait_time}s remaining`);
          }

          if (statusParts.length > 0) {
            const statusText = statusParts.join(' · ');
            setSessions((prev) =>
              prev.map((s) =>
                s.id === targetSessionId
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId ? { ...m, renderStatus: statusText } : m
                      ),
                    }
                  : s
              )
            );
          }
        }

        const statusResp = await fetch(`${AI_HORDE_BASE_URL}/status/${jobId}`, {
          headers: {
            apikey: AI_HORDE_API_KEY,
            'Client-Agent': 'NexaArchAI:1.0:web',
          },
          signal: controller.signal,
        });

        if (!statusResp.ok) {
          throw new Error(`Failed to fetch completed image (status ${statusResp.status}).`);
        }

        const statusData = (await statusResp.json()) as {
          generations?: Array<{ img?: string }>;
        };

        const rawImg = statusData.generations?.[0]?.img || '';
        if (!rawImg) {
          throw new Error('AI Horde completed the job without returning an image.');
        }

        const finalSrc =
          rawImg.startsWith('http://') ||
          rawImg.startsWith('https://') ||
          rawImg.startsWith('data:')
            ? rawImg
            : `data:image/webp;base64,${rawImg}`;

        const mimeType = finalSrc.startsWith('data:image/png')
          ? 'image/png'
          : finalSrc.startsWith('data:image/jpeg')
          ? 'image/jpeg'
          : 'image/webp';

        const renderedImages: GeneratedImage[] = [
          {
            id: `gen-${Date.now()}-0`,
            mimeType,
            dataUrl: finalSrc,
            prompt: enhancedPrompt,
          },
        ];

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
                          content: data.text || 'Generated architectural visualization.',
                          generatedImages: renderedImages,
                        }
                      : m
                  ),
                }
              : s
          )
        );
      } catch (err) {
        if (controller.signal.aborted) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, isGeneratingImage: false, renderStatus: undefined }
                        : m
                    ),
                  }
                : s
            )
          );
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to generate image right now.';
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
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [memories]
  );

  const handleSendMessage = useCallback(
    (
      text: string,
      images: AttachmentImage[],
      generateImageMode = false,
      modeOverride?: AssistantMode
    ) => {
      if (!activeSession) return;

      if (modeOverride && modeOverride !== assistantMode) {
        setAssistantMode(modeOverride);
      }

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: text,
        images: images.length > 0 ? images : undefined,
        createdAt: Date.now(),
      };

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now() + 1}`,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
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
                updatedAt: Date.now(),
                messages: [...updatedHistory, assistantMsg],
              }
            : s
        )
      );

      void extractAndSaveMemories(text);

      if (generateImageMode || shouldAutoGenerateImage(text)) {
        void generateImageReply(activeSession.id, text, images, assistantMsg.id);
      } else {
        void streamAssistantReply(
          activeSession.id,
          updatedHistory,
          assistantMsg.id,
          modeOverride || assistantMode
        );
      }
    },
    [activeSession, assistantMode, extractAndSaveMemories, generateImageReply, streamAssistantReply]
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
    const freshAssistantId = `assistant-${Date.now()}`;
    const freshAssistant: ChatMessage = {
      id: freshAssistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, messages: [...historyWithoutLast, freshAssistant] }
          : s
      )
    );

    const lastUserMsg = [...historyWithoutLast].reverse().find((m) => m.role === 'user');
    if (lastUserMsg && shouldAutoGenerateImage(lastUserMsg.content)) {
      void generateImageReply(
        activeSession.id,
        lastUserMsg.content,
        lastUserMsg.images || [],
        freshAssistantId
      );
    } else {
      void streamAssistantReply(activeSession.id, historyWithoutLast, freshAssistantId);
    }
  }, [activeSession, generateImageReply, isStreaming, streamAssistantReply]);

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
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return;
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  }, [handleStopStreaming, sessions]);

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
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptySession();
          setActiveSessionId(fresh.id);
          return [fresh];
        }
        if (id === activeSessionId) {
          setActiveSessionId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeSessionId, handleStopStreaming]
  );

  const handleAuthenticate = (payload: { name: string; email: string; specialty: string }) => {
    const isAuthorizedVipEmail = payload.email.trim().toLowerCase() === 'ashoksolanki1254@gmail.com';
    setUser((prev) => ({
      ...prev,
      name: payload.name,
      email: payload.email,
      specialty: payload.specialty,
      isSignedIn: true,
      planTier: isAuthorizedVipEmail ? 'advanced' : prev.planTier,
      isVip: isAuthorizedVipEmail ? true : prev.isVip,
    }));

    const profileFacts: Array<{ fact: string; category: MemoryCategory }> = [];
    if (payload.name.trim()) {
      profileFacts.push({ fact: `Name: ${payload.name.trim()}`, category: 'profile' });
    }
    if (payload.specialty.trim()) {
      profileFacts.push({ fact: `Focus: ${payload.specialty.trim()}`, category: 'profile' });
    }
    if (profileFacts.length > 0) {
      mergeMemoryFacts(profileFacts);
    }
  };

  const handleSignOut = () => {
    setUser((prev) => ({
      ...DEFAULT_USER,
      planTier: prev.planTier,
      isVip: prev.isVip,
    }));
  };

  const handleSelectPlan = (plan: PlanTierId) => {
    setUser((prev) => ({
      ...prev,
      planTier: plan,
      isVip: plan === 'advanced' ? prev.isVip : false,
    }));
  };

  const handleUnlockVip = useCallback((codeOrEmail: string): boolean => {
    const normalized = codeOrEmail.trim().toLowerCase();
    if (normalized === 'nexapapa2026' || normalized === 'ashoksolanki1254@gmail.com') {
      setUser((prev) => ({
        ...prev,
        planTier: 'advanced',
        isVip: true,
      }));
      return true;
    }
    return false;
  }, []);

  return (
    <div className="nexa-cyber-grid relative flex h-screen w-screen overflow-hidden text-slate-100">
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
        memoryCount={memories.length}
        onOpenMemory={() => setIsMemoryOpen(true)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onSignOut={handleSignOut}
        onOpenPricing={() => setIsPricingOpen(true)}
      />

      <ChatWorkspace
        isSidebarOpen={isSidebarOpen}
        onOpenSidebar={() => setIsSidebarOpen(true)}
        hasOpenModal={isAuthOpen || isPricingOpen || isMemoryOpen}
        onBackToHome={handleBackToHome}
        assistantMode={assistantMode}
        onChangeMode={setAssistantMode}
        messages={activeSession?.messages || []}
        isStreaming={isStreaming}
        onSendMessage={handleSendMessage}
        onOpenQuickStartCard={handleOpenQuickStartCard}
        onStopStreaming={handleStopStreaming}
        onRetryLast={handleRetryLast}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenPricing={() => setIsPricingOpen(true)}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onBackToHome={handleBackToHome}
        onAuthenticate={handleAuthenticate}
      />

      <PricingModal
        isOpen={isPricingOpen}
        onClose={() => setIsPricingOpen(false)}
        onBackToHome={handleBackToHome}
        currentPlan={user.planTier}
        isVip={Boolean(user.isVip)}
        onSelectPlan={handleSelectPlan}
        onUnlockVip={handleUnlockVip}
      />

      <MemoryModal
        isOpen={isMemoryOpen}
        onClose={() => setIsMemoryOpen(false)}
        onBackToHome={handleBackToHome}
        memories={memories}
        onAddMemory={(fact, category) => mergeMemoryFacts([{ fact, category }])}
        onDeleteMemory={(id) =>
          setMemories((prev) => prev.filter((item) => item.id !== id))
        }
        onClearMemories={() => setMemories([])}
      />
    </div>
  );
}
