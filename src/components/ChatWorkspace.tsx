import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Box,
  Building2,
  Check,
  Clock,
  Compass,
  Copy,
  Download,
  Feather,
  FileText,
  Film,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  ImagePlus,
  Lightbulb,
  Mic,
  MicOff,
  Palette,
  PanelLeftOpen,
  Paperclip,
  PenTool,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trees,
  UtensilsCrossed,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import {
  QUICK_START_PROMPTS_BY_MODE,
  type AssistantMode,
  type AttachmentImage,
  type ChatMessage,
  type ImageAspectRatio,
  type QuickStartPrompt,
  type UserProfile,
} from '../types/chat';
import {
  computeUsageQuota,
  formatCountdown,
  FREE_IMAGE_LIMIT,
  FREE_TEXT_LIMIT,
  type UsageLog,
} from '../utils/rateLimits';
import { sanitizeErrorMessage, stripFoodTokens } from '../utils/apiHelpers';
import { detectImageGenerationIntent } from '../utils/imageIntent';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NexaLogo } from './NexaLogo';
import { SketchModal } from './SketchModal';
import { VideoPreviewCard } from './VideoPreviewCard';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

export interface RateLimitAlert {
  type: 'text' | 'image';
  message: string;
  resetAt: number | null;
}

export interface SendMessageOptions {
  generateImageMode?: boolean;
  imageAspectRatio?: ImageAspectRatio;
  generateVideoMode?: boolean;
  videoAspectRatio?: '16:9' | '9:16' | '1:1';
  videoDuration?: 4 | 6 | 8;
  modeOverride?: AssistantMode;
}

interface ChatWorkspaceProps {
  activeSessionId?: string;
  isSidebarOpen: boolean;
  onOpenSidebar: () => void;
  hasOpenModal: boolean;
  onBackToHome: () => void;
  assistantMode: AssistantMode;
  onChangeMode: (mode: AssistantMode) => void;
  messages: ChatMessage[];
  isStreaming: boolean;
  onSendMessage: (
    text: string,
    images: AttachmentImage[],
    options?: SendMessageOptions
  ) => boolean;
  onOpenQuickStartCard: (title: string, greeting: string) => void;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  onMessageFeedback: (messageId: string, feedback: 'like' | 'dislike' | null) => void;
  user: UserProfile;
  usageLog: UsageLog;
  limitAlert: RateLimitAlert | null;
  onDismissLimitAlert: () => void;
  onTriggerLimitAlert: (alert: RateLimitAlert) => void;
  onOpenAuth: () => void;
  onOpenPricing: () => void;
}

function getCategoryIcon(category: QuickStartPrompt['category']) {
  switch (category) {
    case 'student':
      return <GraduationCap className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />;
    case 'movies':
      return <Film className="h-4.5 w-4.5 text-purple-600 dark:text-purple-400" />;
    case 'health':
      return <HeartPulse className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />;
    case 'startup':
      return <Lightbulb className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400" />;
    case 'cooking':
      return <UtensilsCrossed className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />;
    case 'interior-exterior':
      return <Building2 className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />;
    case 'colour':
      return <Palette className="h-4.5 w-4.5 text-rose-600 dark:text-rose-400" />;
    case 'floorplan':
      return <Box className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />;
    case 'landscape':
      return <Trees className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400" />;
    case 'poetry':
      return <Feather className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />;
    case 'prose':
      return <BookOpen className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />;
    case 'grammar':
      return <PenTool className="h-4.5 w-4.5 text-purple-600 dark:text-purple-400" />;
    case 'science':
    default:
      return <FlaskConical className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />;
  }
}

function isExpiredSignedImageUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    const amzDate = parsed.searchParams.get('X-Amz-Date');
    const amzExpires = parsed.searchParams.get('X-Amz-Expires');
    if (!amzDate || !amzExpires) return false;
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(amzDate);
    if (!match) return false;
    const issuedMs = Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6])
    );
    const ttlSec = Number.parseInt(amzExpires, 10);
    if (!Number.isFinite(ttlSec) || ttlSec <= 0) return false;
    return Date.now() >= issuedMs + ttlSec * 1000 - 5000;
  } catch {
    return false;
  }
}

function GeneratedRenderCard({
  genImg,
  index,
}: {
  genImg: {
    id: string;
    mimeType: string;
    dataUrl: string;
    prompt: string;
    aspectRatio?: ImageAspectRatio;
  };
  index: number;
}) {
  const isExpired = isExpiredSignedImageUrl(genImg.dataUrl);
  const [srcUrl, setSrcUrl] = useState(isExpired ? '' : genImg.dataUrl);
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'error'>(
    isExpired ? 'error' : 'loading'
  );
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'done'>('idle');

  useEffect(() => {
    const expired = isExpiredSignedImageUrl(genImg.dataUrl);
    setSrcUrl(expired ? '' : genImg.dataUrl);
    setLoadState(expired ? 'error' : 'loading');
  }, [genImg.dataUrl]);

  const handleDownloadHd = async () => {
    if (downloadState === 'downloading') return;
    setDownloadState('downloading');
    const stamp = Date.now();
    const baseName = `nexa-arch-hd-${stamp}-${index + 1}`;
    const proxyUrl = srcUrl.startsWith('https://')
      ? `/api/download-image?url=${encodeURIComponent(srcUrl)}&filename=${encodeURIComponent(`${baseName}.png`)}`
      : srcUrl;

    const triggerBlobDownload = (blob: Blob, filename: string) => {
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    };

    try {
      const fetchTarget = srcUrl.startsWith('https://') ? proxyUrl : srcUrl;
      const resp = await fetch(fetchTarget);
      if (!resp.ok) throw new Error('Image fetch failed');

      const rawBlob = await resp.blob();

      // Upscale smaller renders cleanly to crisp 2x HD PNG on an offscreen canvas
      try {
        const bitmapUrl = URL.createObjectURL(rawBlob);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Decode failed'));
          el.src = bitmapUrl;
        });
        URL.revokeObjectURL(bitmapUrl);

        const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
        if (maxDim > 0 && maxDim < 1024) {
          const scale = maxDim <= 640 ? 2 : 1024 / maxDim;
          const outW = Math.round(img.naturalWidth * scale);
          const outH = Math.round(img.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, outW, outH);
            const hdBlob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/png', 1)
            );
            if (hdBlob) {
              triggerBlobDownload(hdBlob, `${baseName}.png`);
              setDownloadState('done');
              setTimeout(() => setDownloadState('idle'), 2000);
              return;
            }
          }
        }
      } catch {
        // Fall through to saving the fetched full-quality blob directly
      }

      const ext = genImg.mimeType.includes('png')
        ? 'png'
        : genImg.mimeType.includes('webp') || srcUrl.toLowerCase().includes('.webp')
        ? 'webp'
        : 'jpg';
      triggerBlobDownload(rawBlob, `${baseName}.${ext}`);
      setDownloadState('done');
      setTimeout(() => setDownloadState('idle'), 2000);
    } catch {
      const link = document.createElement('a');
      link.href = proxyUrl;
      link.download = `${baseName}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setDownloadState('done');
      setTimeout(() => setDownloadState('idle'), 2000);
    }
  };

  const handleReloadImage = () => {
    setLoadState('loading');
    setSrcUrl('');
    requestAnimationFrame(() => setSrcUrl(genImg.dataUrl));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/75 dark:bg-slate-950/75">
      <div className="relative min-h-[280px] sm:min-h-[340px] w-full bg-slate-100 dark:bg-[#060913] flex items-center justify-center">
        {loadState === 'loading' && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 dark:from-[#080E1F] dark:via-[#0D132B] dark:to-[#080E1F] p-6">
            <div className="h-full w-full max-w-sm space-y-3 flex flex-col items-center justify-center">
              <div className="h-10 w-10 rounded-xl border border-sky-300 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10 flex items-center justify-center dark:shadow-[0_0_24px_rgba(56,189,248,0.2)]">
                <Wand2 className="h-5 w-5 text-sky-600 dark:text-sky-400 animate-pulse" />
              </div>
              <div className="w-48 h-2 rounded-full bg-slate-200 dark:bg-slate-800/90 overflow-hidden">
                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-sky-500 to-purple-500 dark:from-sky-400 dark:to-purple-500 animate-pulse" />
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Rendering your image...
              </p>
            </div>
          </div>
        )}

        {loadState === 'error' ? (
          <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="h-6 w-6 text-rose-500 dark:text-rose-400" />
            <p className="max-w-xs text-xs text-slate-600 dark:text-slate-300">
              {isExpired
                ? 'This earlier temporary image link has expired. Generate it again to save a permanent copy.'
                : 'Image preview took too long or failed to load.'}
            </p>
            {!isExpired && (
              <button
                type="button"
                onClick={handleReloadImage}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry render</span>
              </button>
            )}
          </div>
        ) : (
          srcUrl && (
            <img
              src={srcUrl}
              alt={genImg.prompt || 'Nexa Arch AI architectural render'}
              referrerPolicy="no-referrer"
              onLoad={() => setLoadState('loaded')}
              onError={() => setLoadState('error')}
              className={`max-h-[480px] w-full object-contain transition-opacity duration-300 ${
                loadState === 'loaded' ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800/80 dark:bg-slate-900/75">
        <span className="truncate text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          AI Visual Render{genImg.aspectRatio ? ` · ${genImg.aspectRatio}` : ''}
        </span>
        <button
          type="button"
          onClick={handleDownloadHd}
          disabled={loadState !== 'loaded' || downloadState === 'downloading'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 transition-colors hover:border-sky-400 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:border-sky-400/70 dark:hover:bg-sky-500/25 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
        >
          {downloadState === 'done' ? (
            <>
              <Check className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
              <span>Saved HD</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" />
              <span>{downloadState === 'downloading' ? 'Preparing HD...' : 'Download HD'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

async function fileToAttachment(file: File): Promise<AttachmentImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const data = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name || 'uploaded-image',
        mimeType: file.type || 'image/jpeg',
        data,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function ChatWorkspace({
  activeSessionId,
  isSidebarOpen,
  onOpenSidebar,
  hasOpenModal,
  onBackToHome,
  assistantMode,
  onChangeMode,
  messages,
  isStreaming,
  onSendMessage,
  onOpenQuickStartCard,
  onStopStreaming,
  onRetryLast,
  onMessageFeedback,
  user,
  usageLog,
  limitAlert,
  onDismissLimitAlert,
  onTriggerLimitAlert,
  onOpenAuth,
  onOpenPricing,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentImage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isImageGenMode, setIsImageGenMode] = useState(false);
  const [imageAspectRatio, setImageAspectRatio] = useState<ImageAspectRatio>('1:1');
  const [autoImageSuppressed, setAutoImageSuppressed] = useState(false);
  const [manualRatioOverride, setManualRatioOverride] = useState<ImageAspectRatio | null>(null);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [isSketchModalOpen, setIsSketchModalOpen] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<
    Array<{ id: string; name: string; content: string; size: number }>
  >([]);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachFileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAutoScrollPinnedRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const autoImageIntent =
    !isImageGenMode && !autoImageSuppressed
      ? detectImageGenerationIntent(input, { hasAttachments: attachments.length > 0 })
      : { isImageRequest: false };
  const effectiveImageGenMode = isImageGenMode || autoImageIntent.isImageRequest;
  const resolvedImageRatio: ImageAspectRatio =
    manualRatioOverride || autoImageIntent.suggestedAspectRatio || imageAspectRatio;

  useEffect(() => {
    setIsImageGenMode(false);
    setAutoImageSuppressed(false);
    setManualRatioOverride(null);
    setIsPlusMenuOpen(false);
    setAttachedFiles([]);
  }, [activeSessionId, assistantMode]);

  useEffect(() => {
    if (!isPlusMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        plusMenuContainerRef.current &&
        !plusMenuContainerRef.current.contains(e.target as Node)
      ) {
        setIsPlusMenuOpen(false);
      }
    };
    const handleEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setIsPlusMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isPlusMenuOpen]);

  const quota = computeUsageQuota(usageLog, user, now);
  const shouldTickCountdown =
    !quota.isUnlimited && (quota.text.isExceeded || quota.image.isExceeded || Boolean(limitAlert));

  useEffect(() => {
    if (!shouldTickCountdown) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [shouldTickCountdown]);

  useEffect(() => {
    if (limitAlert?.resetAt && now >= limitAlert.resetAt) {
      onDismissLimitAlert();
    }
  }, [limitAlert, now, onDismissLimitAlert]);

  const lastMessage = messages[messages.length - 1];
  const lastContentLength = lastMessage?.content?.length ?? 0;
  const lastGenImagesCount = lastMessage?.generatedImages?.length ?? 0;
  const lastHasVideo = Boolean(lastMessage?.generatedVideo);

  useEffect(() => {
    if (!isAutoScrollPinnedRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    if (isStreaming) {
      let frameId = 0;
      const chaseBottom = () => {
        const target = container.scrollHeight - container.clientHeight;
        const delta = target - container.scrollTop;
        if (delta > 1) {
          container.scrollTop += Math.max(2, delta * 0.3);
          if (container.scrollTop < target - 1) {
            frameId = requestAnimationFrame(chaseBottom);
          }
        }
      };
      frameId = requestAnimationFrame(chaseBottom);
      return () => cancelAnimationFrame(frameId);
    }

    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, lastContentLength, lastGenImagesCount, lastHasVideo, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (validFiles.length === 0) {
      setVoiceNotice('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }

    const currentQuota = computeUsageQuota(usageLog, user, Date.now());
    let maxAddable = 4 - attachments.length;
    if (!currentQuota.isUnlimited) {
      const remainingTotal = currentQuota.image.remaining ?? 0;
      const reserveForGen = effectiveImageGenMode ? 1 : 0;
      const remainingForUploads = Math.max(0, remainingTotal - reserveForGen - attachments.length);
      if (remainingForUploads <= 0) {
        onTriggerLimitAlert({
          type: 'image',
          message:
            remainingTotal === 0
              ? `You've used all ${FREE_IMAGE_LIMIT} free image generations & uploads for this 12-hour window.`
              : `You have ${remainingTotal} image slot${remainingTotal === 1 ? '' : 's'} left in your 12-hour window${
                  effectiveImageGenMode ? ' (1 reserved for image generation)' : ''
                }.`,
          resetAt: currentQuota.image.resetAt,
        });
        return;
      }
      if (validFiles.length > remainingForUploads) {
        setVoiceNotice(
          `Attached ${remainingForUploads} photo${
            remainingForUploads === 1 ? '' : 's'
          } — you have ${remainingTotal} image slot${
            remainingTotal === 1 ? '' : 's'
          } left in this 12-hour window.`
        );
      } else {
        setVoiceNotice(null);
      }
      maxAddable = Math.min(maxAddable, remainingForUploads);
    } else {
      setVoiceNotice(null);
    }

    const limited = validFiles.slice(0, Math.max(0, maxAddable));
    if (limited.length === 0) return;
    const converted = await Promise.all(limited.map(fileToAttachment));
    setAttachments((prev) => [...prev, ...converted].slice(0, 4));
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    await handleFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    await handleFiles(e.dataTransfer.files);
  };

  const handleToggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const speechWin = window as SpeechWindow;
    const SpeechRec = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice(
        'Voice dictation is unavailable in this browser. Type your prompt or attach a photo below.'
      );
      return;
    }

    try {
      setVoiceNotice(null);
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      const baseText = input.trim();
      let finalSegment = '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const transcript = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalSegment += `${transcript} `;
          } else {
            interim += transcript;
          }
        }
        const combined = [baseText, finalSegment.trim(), interim.trim()]
          .filter(Boolean)
          .join(' ');
        setInput(combined);
      };

      recognition.onerror = (ev) => {
        setIsListening(false);
        if (ev.error === 'not-allowed') {
          setVoiceNotice('Microphone access was denied. Enable mic permissions to use voice input.');
        } else if (ev.error !== 'aborted') {
          setVoiceNotice('Voice recognition stopped. Please try again or type your request.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setVoiceNotice('Could not start voice input in this browser session.');
    }
  };

  const handleAttachSketch = (image: AttachmentImage) => {
    const currentQuota = computeUsageQuota(usageLog, user, Date.now());
    if (!currentQuota.isUnlimited) {
      const remainingTotal = currentQuota.image.remaining ?? 0;
      const reserveForGen = effectiveImageGenMode ? 1 : 0;
      if (remainingTotal - reserveForGen - attachments.length <= 0) {
        onTriggerLimitAlert({
          type: 'image',
          message:
            remainingTotal === 0
              ? `You've used all ${FREE_IMAGE_LIMIT} free image generations & uploads for this 12-hour window.`
              : `You have ${remainingTotal} image slot${remainingTotal === 1 ? '' : 's'} left in your 12-hour window.`,
          resetAt: currentQuota.image.resetAt,
        });
        return;
      }
    }
    if (attachments.length >= 4) {
      setVoiceNotice('You can attach up to 4 images or sketches per message.');
      return;
    }
    setVoiceNotice(null);
    setAttachments((prev) => [...prev, image].slice(0, 4));
    textareaRef.current?.focus();
  };

  const handleAttachGenericFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    const otherFiles = files.filter((f) => !f.type.startsWith('image/'));

    if (imageFiles.length > 0) {
      const dataTransfer = new DataTransfer();
      imageFiles.forEach((f) => dataTransfer.items.add(f));
      await handleFiles(dataTransfer.files);
    }

    if (otherFiles.length === 0) return;

    const TEXT_EXT_REGEX =
      /\.(txt|md|markdown|csv|tsv|json|xml|ya?ml|js|jsx|mjs|cjs|ts|tsx|py|java|c|cc|cpp|h|hpp|cs|go|rs|php|rb|sql|html?|css|scss|log|env|ini|toml|sh)$/i;
    const MAX_FILE_BYTES = 24_000;
    const remainingSlots = Math.max(0, 4 - attachedFiles.length);

    if (remainingSlots === 0) {
      setVoiceNotice('You can attach up to 4 files per message.');
      return;
    }

    const added: Array<{ id: string; name: string; content: string; size: number }> = [];
    const skipped: string[] = [];

    for (const file of otherFiles.slice(0, remainingSlots)) {
      const isText = file.type.startsWith('text/') || file.type === 'application/json' || TEXT_EXT_REGEX.test(file.name);
      if (!isText) {
        skipped.push(file.name);
        continue;
      }
      try {
        const rawText = await file.text();
        const trimmedContent =
          rawText.length > MAX_FILE_BYTES
            ? `${rawText.slice(0, MAX_FILE_BYTES)}\n\n... [truncated — file exceeds 24 KB]`
            : rawText;
        added.push({
          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          content: trimmedContent,
          size: file.size,
        });
      } catch {
        skipped.push(file.name);
      }
    }

    if (added.length > 0) {
      setAttachedFiles((prev) => [...prev, ...added].slice(0, 4));
    }

    if (skipped.length > 0) {
      setVoiceNotice(
        `Could not read ${skipped.join(', ')}. Attach images or text/code/CSV/JSON files.`
      );
    } else if (added.length > 0) {
      setVoiceNotice(null);
    }
  };

  const submitCurrent = () => {
    if (isStreaming) return;
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0 && attachedFiles.length === 0) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }

    setIsPlusMenuOpen(false);

    const fileBlock =
      attachedFiles.length > 0
        ? attachedFiles
            .map((f) => `Attached file: **${f.name}**\n\`\`\`\n${f.content}\n\`\`\``)
            .join('\n\n')
        : '';

    const baseText =
      trimmed ||
      (attachments.length > 0
        ? isImageGenMode
          ? 'Refine and enhance this attached image while preserving its original subject and features.'
          : 'Analyze this attached image or sketch and provide helpful, detailed feedback.'
        : 'Please review and summarize the attached file(s).');

    const promptText = fileBlock ? `${baseText}\n\n${fileBlock}` : baseText;

    const submittedImageMode: boolean | undefined = isImageGenMode
      ? true
      : autoImageSuppressed || !trimmed || attachedFiles.length > 0
      ? false
      : undefined;

    isAutoScrollPinnedRef.current = true;
    const accepted = onSendMessage(promptText, attachments, {
      generateImageMode: submittedImageMode,
      imageAspectRatio:
        manualRatioOverride ||
        autoImageIntent.suggestedAspectRatio ||
        (isImageGenMode ? imageAspectRatio : undefined),
      generateVideoMode: false,
    });
    if (accepted) {
      setInput('');
      setAttachments([]);
      setAttachedFiles([]);
      setVoiceNotice(null);
      setIsImageGenMode(false);
      setAutoImageSuppressed(false);
      setManualRatioOverride(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrent();
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(stripFoodTokens(text));
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleShareMessage = async (id: string, text: string) => {
    const shareText = `${stripFoodTokens(text)}\n\n— Shared via Nexa Arch AI`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'Nexa Arch AI',
          text: shareText,
        });
        setSharedId(id);
        setTimeout(() => setSharedId((curr) => (curr === id ? null : curr)), 2000);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // Fall through to clipboard copy when native share is blocked inside iframe
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSharedId(id);
      setTimeout(() => setSharedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div
      className="relative flex flex-1 flex-col h-full min-w-0 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Top Header Bar */}
      <header className="relative z-10 border-b border-slate-200/85 bg-white/80 backdrop-blur-md dark:border-slate-800/75 dark:bg-[#060913]/80">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
            {!isSidebarOpen && (
              <button
                type="button"
                onClick={onOpenSidebar}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-sky-500/45 dark:hover:text-sky-300 cursor-pointer shrink-0"
                aria-label="Open sidebar"
                title="Open sidebar"
              >
                <PanelLeftOpen className="h-4.5 w-4.5" />
              </button>
            )}
            {isSidebarOpen && (
              <button
                type="button"
                onClick={onOpenSidebar}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-sky-500/45 dark:hover:text-sky-300 cursor-pointer shrink-0 lg:hidden"
                aria-label="Open navigation"
              >
                <PanelLeftOpen className="h-4.5 w-4.5" />
              </button>
            )}

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <NexaLogo size="sm" />
              <span className="font-display text-sm sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
                Nexa Arch AI
              </span>
              {(!isEmpty || hasOpenModal) && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="ml-0.5 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:border-sky-500/50 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap shrink-0"
                  aria-label="Back to Home"
                  title="Back to Home"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden min-[440px]:inline">Back</span>
                </button>
              )}
            </div>
          </div>

          {/* Center Segmented Pill Mode Toggle (Wide Desktop) */}
          <div
            role="group"
            aria-label="AI Studio Mode"
            className="hidden xl:inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100/95 p-1 shadow-xs dark:border-white/10 dark:bg-[#141720] dark:shadow-none shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeMode('general')}
              aria-pressed={assistantMode === 'general'}
              title="All-in-one smart assistant"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'general'
                  ? 'border border-purple-300 bg-white text-purple-800 shadow-xs dark:border-purple-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'general'
                    ? 'text-purple-600 dark:text-purple-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>General AI</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('arch')}
              aria-pressed={assistantMode === 'arch'}
              title="Specializing in Exterior, Interior & 3D Architecture"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'arch'
                  ? 'border border-sky-300 bg-white text-sky-800 shadow-xs dark:border-sky-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Compass
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'arch'
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>Arch & Design Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('teacher')}
              aria-pressed={assistantMode === 'teacher'}
              title="Dedicated studio for teachers & educators"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'teacher'
                  ? 'border border-emerald-300 bg-white text-emerald-800 shadow-xs dark:border-emerald-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <GraduationCap
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'teacher'
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span>Teacher Studio</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user.isSignedIn && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-700/80 dark:bg-[#141720] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
                title={`Signed in as ${user.email || user.name}`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-sky-500 to-purple-600 text-[10px] font-bold text-white">
                  {(user.name.trim()[0] || 'U').toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[92px] truncate">
                  {user.name.trim().split(/\s+/)[0]}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={user.isSignedIn || user.isVip ? onOpenPricing : onOpenAuth}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-700/80 dark:bg-[#141720] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user.isVip
                ? 'VIP Lifetime'
                : user.isSignedIn
                ? user.planTier === 'free'
                  ? 'Upgrade'
                  : 'Studio Plan'
                : 'Sign In'}
            </button>
          </div>
        </div>

        {/* Compact / Split-View Mode Switcher Row */}
        <div className="flex xl:hidden justify-center border-t border-slate-200/70 px-3 py-2 dark:border-slate-800/60">
          <div
            role="group"
            aria-label="AI Studio Mode Mobile"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-slate-200 bg-slate-100 p-1 dark:border-white/10 dark:bg-[#141720] dark:shadow-none"
          >
            <button
              type="button"
              onClick={() => onChangeMode('general')}
              aria-pressed={assistantMode === 'general'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'general'
                  ? 'border border-purple-300 bg-white text-purple-800 shadow-xs dark:border-purple-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-purple-600 dark:text-purple-300" />
              <span>General AI</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('arch')}
              aria-pressed={assistantMode === 'arch'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'arch'
                  ? 'border border-sky-300 bg-white text-sky-800 shadow-xs dark:border-sky-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Compass className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-300" />
              <span>Arch & Design Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('teacher')}
              aria-pressed={assistantMode === 'teacher'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'teacher'
                  ? 'border border-emerald-300 bg-white text-emerald-800 shadow-xs dark:border-emerald-400/45 dark:bg-[#2a2d3a] dark:text-white dark:shadow-none'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <GraduationCap className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-300" />
              <span>Teacher Studio</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Thread / Welcome Screen */}
      <main
        ref={scrollContainerRef}
        onScroll={() => {
          const container = scrollContainerRef.current;
          if (!container) return;
          const distanceFromBottom =
            container.scrollHeight - container.scrollTop - container.clientHeight;
          isAutoScrollPinnedRef.current = distanceFromBottom < 120;
        }}
        className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-6"
      >
        {isEmpty ? (
          <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center py-10 sm:py-14">
            <NexaLogo size="lg" />

            <h1 className="mt-6 text-center font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              {assistantMode === 'arch'
                ? 'Design Spaces & Solve Complex Ideas'
                : assistantMode === 'teacher'
                ? 'Teach Smarter, Inspire Students & Save Prep Time'
                : 'Think Smarter, Learn Faster & Create'}
            </h1>
            <p className="mt-3 max-w-xl text-center text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400 transition-opacity duration-200">
              {assistantMode === 'arch'
                ? 'Specializing in Interior & Exterior Design, Colour Selection, and 3D spatial layouts—with photo critique and instant visual renders.'
                : assistantMode === 'teacher'
                ? 'Dedicated teaching studio for poetry & prose analysis, grammar worksheets, science concepts, lesson plans, and classroom quizzes.'
                : 'Your all-in-one smart AI assistant for study prep, movies & series, health guidance, creative startups, and everyday cooking & recipes.'}
            </p>

            {/* Quick-start Prompt Cards */}
            <div className="mt-9 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2">
              {QUICK_START_PROMPTS_BY_MODE[assistantMode].map((item, idx, list) => {
                const isCenteredLast = list.length % 2 === 1 && idx === list.length - 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      isAutoScrollPinnedRef.current = true;
                      onOpenQuickStartCard(item.title, item.greeting);
                      requestAnimationFrame(() => textareaRef.current?.focus());
                    }}
                    className={`group flex flex-col items-start rounded-2xl border border-slate-200 bg-white/85 p-4.5 text-left shadow-xs transition-all hover:border-sky-400 hover:bg-white hover:shadow-md dark:border-slate-800/90 dark:bg-slate-900/55 dark:shadow-none dark:hover:border-sky-500/50 dark:hover:bg-slate-900/85 dark:hover:shadow-[0_0_26px_rgba(56,189,248,0.1)] cursor-pointer ${
                      isCenteredLast ? 'sm:col-span-2 sm:mx-auto sm:w-[calc(50%-0.4375rem)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 group-hover:border-sky-300 dark:border-slate-800 dark:bg-[#070B16] dark:group-hover:border-sky-500/35">
                        {getCategoryIcon(item.category)}
                      </div>
                      <span className="font-display text-sm font-semibold text-slate-900 group-hover:text-sky-700 dark:text-slate-100 dark:group-hover:text-sky-200 transition-colors">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-7 py-7 pb-10">
            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[78%] space-y-2.5 rounded-2xl border border-sky-200/90 bg-sky-50 px-4.5 py-3.5 text-slate-900 shadow-xs dark:border-white/10 dark:bg-[#2f2f2f] dark:text-white dark:shadow-sm">
                      {msg.images && msg.images.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {msg.images.map((img) => (
                            <div
                              key={img.id}
                              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/15 dark:bg-slate-950/70"
                            >
                              <img
                                src={img.previewUrl}
                                alt={img.name}
                                referrerPolicy="no-referrer"
                                className="max-h-56 w-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-900 dark:text-white">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="group flex items-start gap-3.5 sm:gap-4">
                  <div className="mt-0.5 shrink-0">
                    <NexaLogo size="sm" />
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-display font-semibold text-slate-900 dark:text-slate-200">
                        Nexa Arch AI
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums text-slate-400 dark:text-slate-500">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {msg.isError ? (
                      <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                          <div className="flex-1">
                            <p>{sanitizeErrorMessage(msg.content)}</p>
                            {isLast && !isStreaming && (
                              <button
                                type="button"
                                onClick={onRetryLast}
                                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100/70 dark:border-rose-400/40 dark:bg-rose-500/15 dark:text-rose-100 dark:hover:bg-rose-500/25 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Retry response</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col">
                        {msg.generatedImages && msg.generatedImages.length > 0 && (
                          <div className="mb-4 max-w-xl space-y-3">
                            {msg.generatedImages.map((genImg, imgIdx) => (
                              <GeneratedRenderCard key={genImg.id} genImg={genImg} index={imgIdx} />
                            ))}
                          </div>
                        )}

                        {msg.generatedVideo && (
                          <div className="mb-4 max-w-xl">
                            <VideoPreviewCard video={msg.generatedVideo} />
                          </div>
                        )}

                        {msg.isGeneratingVideo && !msg.generatedVideo ? (
                          <div className="mb-2 max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900/55">
                            <div className="mx-auto flex max-w-sm flex-col items-center justify-center gap-3 text-center">
                              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10">
                                <Video className="h-5 w-5 text-rose-600 dark:text-rose-400 animate-pulse" />
                              </div>
                              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Preparing your video preview...
                              </p>
                              <div className="h-2 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800/90">
                                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-rose-500 via-purple-500 to-sky-500 animate-pulse" />
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Directing scenes, camera motion & lighting beats
                              </p>
                            </div>
                          </div>
                        ) : msg.isGeneratingImage &&
                          (!msg.generatedImages || msg.generatedImages.length === 0) ? (
                          <div className="mb-2 max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900/55">
                            <div className="mx-auto flex max-w-sm flex-col items-center justify-center gap-3 text-center">
                              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-300 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10">
                                <Wand2 className="h-5 w-5 text-sky-600 dark:text-sky-400 animate-pulse" />
                              </div>
                              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Rendering your image...
                              </p>
                              <div className="h-2 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800/90">
                                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-sky-500 to-purple-500 dark:from-sky-400 dark:to-purple-500 animate-pulse" />
                              </div>
                              {msg.renderStatus && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {msg.renderStatus}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : msg.content ? (
                          <div
                            className={
                              /\{\{food:/i.test(msg.content) ? 'w-full max-w-2xl' : 'max-w-[70ch]'
                            }
                          >
                            <MarkdownRenderer
                              content={msg.content}
                              isStreaming={Boolean(isLast && isStreaming)}
                            />
                            {isLast && isStreaming && (
                              <span
                                className="mt-1 inline-block h-4 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400 animate-pulse align-middle"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        ) : isLast && isStreaming ? (
                          <div className="flex items-center gap-2 py-1 text-sm text-slate-500 dark:text-slate-400">
                            <span className="inline-block h-2 w-2 rounded-full bg-sky-500 dark:bg-sky-400 animate-pulse" />
                            <span>
                              {msg.isGeneratingVideo || msg.requestKind === 'video'
                                ? 'Preparing your video preview...'
                                : msg.isGeneratingImage || msg.requestKind === 'image'
                                ? 'Rendering your image...'
                                : 'Thinking...'}
                            </span>
                          </div>
                        ) : (
                          <p className="text-sm text-rose-600 dark:text-rose-300">
                            Response generation stopped before text was received.
                          </p>
                        )}

                        {(() => {
                          const isOpeningGreeting =
                            idx === 0 &&
                            !msg.generatedImages?.length &&
                            !msg.generatedVideo;
                          const actionText =
                            msg.content ||
                            msg.generatedVideo?.enhancedPrompt ||
                            msg.generatedImages?.[0]?.prompt ||
                            '';
                          const showActions =
                            !isOpeningGreeting &&
                            Boolean(actionText) &&
                            !(isLast && isStreaming);

                          if (!showActions) return null;

                          return (
                            <div
                              className="mt-3 flex items-center gap-1 pt-0.5"
                              role="toolbar"
                              aria-label="Response actions"
                            >
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg.id, actionText)}
                                title={copiedId === msg.id ? 'Copied' : 'Copy response'}
                                aria-label={copiedId === msg.id ? 'Copied response' : 'Copy response'}
                                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 cursor-pointer ${
                                  copiedId === msg.id
                                    ? 'text-sky-700 bg-sky-100 dark:text-sky-300 dark:bg-sky-500/15'
                                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white'
                                }`}
                              >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-4 w-4" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onMessageFeedback(
                                  msg.id,
                                  msg.feedback === 'like' ? null : 'like'
                                )
                              }
                              aria-pressed={msg.feedback === 'like'}
                              title={msg.feedback === 'like' ? 'Remove like' : 'Good response'}
                              aria-label={msg.feedback === 'like' ? 'Remove like' : 'Like response'}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 cursor-pointer ${
                                msg.feedback === 'like'
                                  ? 'text-emerald-700 bg-emerald-100 dark:text-emerald-400 dark:bg-emerald-500/12'
                                  : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/75 dark:hover:text-slate-100'
                              }`}
                            >
                              <ThumbsUp
                                className={`h-4 w-4 ${
                                  msg.feedback === 'like' ? 'fill-current' : ''
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onMessageFeedback(
                                  msg.id,
                                  msg.feedback === 'dislike' ? null : 'dislike'
                                )
                              }
                              aria-pressed={msg.feedback === 'dislike'}
                              title={msg.feedback === 'dislike' ? 'Remove dislike' : 'Needs improvement'}
                              aria-label={
                                msg.feedback === 'dislike' ? 'Remove dislike' : 'Dislike response'
                              }
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 cursor-pointer ${
                                msg.feedback === 'dislike'
                                  ? 'text-rose-700 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/12'
                                  : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/75 dark:hover:text-slate-100'
                              }`}
                            >
                              <ThumbsDown
                                className={`h-4 w-4 ${
                                  msg.feedback === 'dislike' ? 'fill-current' : ''
                                }`}
                              />
                            </button>

                              <button
                                type="button"
                                onClick={() => handleShareMessage(msg.id, actionText)}
                                title={sharedId === msg.id ? 'Copied to share' : 'Share response'}
                                aria-label={
                                  sharedId === msg.id ? 'Response ready to share' : 'Share response'
                                }
                                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 cursor-pointer ${
                                  sharedId === msg.id
                                    ? 'text-sky-700 bg-sky-100 dark:text-sky-300 dark:bg-sky-500/15'
                                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white'
                                }`}
                              >
                                {sharedId === msg.id ? (
                                  <>
                                    <Check className="h-4 w-4" />
                                    <span>Ready to share</span>
                                  </>
                                ) : (
                                  <Share2 className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-sm">
          <div className="rounded-2xl border border-dashed border-sky-500 bg-white/95 px-8 py-6 text-center shadow-2xl dark:border-sky-400 dark:bg-slate-900/90">
            <ImagePlus className="mx-auto h-8 w-8 text-sky-600 dark:text-sky-400" />
            <p className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Drop room or building photos here
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Nexa Arch AI will inspect proportions, lighting, and materials
            </p>
          </div>
        </div>
      )}

      {/* Prompt Composer Footer */}
      <div className="relative z-10 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-3xl">
          {(() => {
            const passiveLimit: RateLimitAlert | null = !quota.isUnlimited
              ? effectiveImageGenMode && quota.image.isExceeded
                ? {
                    type: 'image',
                    message: `You've used all ${FREE_IMAGE_LIMIT} free image generations & uploads for this 12-hour window.`,
                    resetAt: quota.image.resetAt,
                  }
                : !effectiveImageGenMode && quota.text.isExceeded
                ? {
                    type: 'text',
                    message: `You've reached your limit of ${FREE_TEXT_LIMIT} free messages for this 12-hour window.`,
                    resetAt: quota.text.resetAt,
                  }
                : null
              : null;

            const activeLimit = limitAlert || passiveLimit;
            if (!activeLimit) return null;

            const countdownLabel = formatCountdown(activeLimit.resetAt, now);

            return (
              <div
                role="alert"
                className="mb-2.5 flex flex-col gap-2.5 rounded-2xl border border-amber-300/90 bg-amber-50/95 px-4 py-3 text-amber-950 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-200/75 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 text-xs leading-relaxed">
                    <p className="font-semibold text-amber-950 dark:text-amber-100">
                      {activeLimit.type === 'image'
                        ? 'Image limit reached — take a quick breather'
                        : 'Message limit reached — take a quick breather'}
                    </p>
                    <p className="mt-0.5 text-amber-800 dark:text-amber-200/90">
                      {activeLimit.message}{' '}
                      {activeLimit.resetAt && (
                        <span className="font-semibold tabular-nums text-amber-950 dark:text-amber-100">
                          Next slot unlocks in {countdownLabel}.
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={onOpenPricing}
                    className="inline-flex h-8 items-center justify-center rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-700 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    Upgrade Plan
                  </button>
                  {limitAlert && (
                    <button
                      type="button"
                      onClick={onDismissLimitAlert}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-200/70 dark:text-amber-300 dark:hover:bg-amber-500/20 cursor-pointer"
                      aria-label="Dismiss limit notice"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {voiceNotice && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 shadow-xs dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-300">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isListening && (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-purple-300 bg-purple-50 px-3.5 py-2 text-xs text-purple-800 dark:border-purple-500/45 dark:bg-purple-500/10 dark:text-purple-200">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-purple-600 dark:bg-purple-400 animate-pulse" />
                <span>Listening for voice prompt... Speak naturally.</span>
              </div>
              <button
                type="button"
                onClick={handleToggleVoice}
                className="font-semibold text-purple-700 hover:text-purple-900 dark:text-purple-300 dark:hover:text-purple-100 cursor-pointer whitespace-nowrap"
              >
                Stop mic
              </button>
            </div>
          )}

          <div className="relative rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-[0_8px_30px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-colors focus-within:border-sky-400 focus-within:shadow-[0_10px_32px_rgba(14,165,233,0.12)] dark:border-slate-800 dark:bg-[#0B1020]/95 dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] dark:focus-within:border-sky-500/60 dark:focus-within:shadow-[0_0_28px_rgba(56,189,248,0.14)]">
            {/* Hidden File Inputs */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={attachFileInputRef}
              type="file"
              accept="image/*,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.php,.rb,.sql,.html,.css,.scss,.log,.ini,.toml,.sh"
              multiple
              onChange={handleAttachGenericFiles}
              className="hidden"
            />

            {/* Attached Photo / Sketch Thumbnails & File Chips */}
            {(attachments.length > 0 || attachedFiles.length > 0) && (
              <div className="mb-2 flex flex-wrap items-center gap-2 px-1.5 pt-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="group relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/85 text-white hover:bg-rose-500 cursor-pointer"
                      aria-label={`Remove ${att.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {attachedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="inline-flex max-w-[220px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#131b30] dark:text-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="truncate font-medium" title={file.name}>
                      {file.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedFiles((prev) => prev.filter((item) => item.id !== file.id))
                      }
                      className="ml-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Image Generation Inline Aspect Ratio Selector */}
            {effectiveImageGenMode && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200/90 bg-sky-50/85 px-3 py-1.5 text-[11px] dark:border-sky-500/35 dark:bg-[#101c2e]">
                <div className="flex items-center gap-1.5 font-medium text-sky-900 dark:text-sky-200">
                  <Wand2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>
                    {isImageGenMode
                      ? 'Image Mode · Auto-HD Prompt'
                      : 'Auto-detected Image · Auto-HD Prompt'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className="inline-flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Image aspect ratio"
                  >
                    {(
                      [
                        { value: '1:1', label: '1:1 Square' },
                        { value: '16:9', label: '16:9 Landscape' },
                        { value: '9:16', label: '9:16 Portrait' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setImageAspectRatio(opt.value);
                          setManualRatioOverride(opt.value);
                        }}
                        aria-pressed={resolvedImageRatio === opt.value}
                        className={`rounded-md px-2 py-0.5 font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          resolvedImageRatio === opt.value
                            ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'text-slate-600 hover:bg-sky-100 dark:text-slate-300 dark:hover:bg-sky-500/20'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isImageGenMode) {
                        setIsImageGenMode(false);
                      } else {
                        setAutoImageSuppressed(true);
                      }
                    }}
                    className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md text-sky-700 transition-colors hover:bg-sky-200/75 dark:text-sky-300 dark:hover:bg-sky-500/25 cursor-pointer"
                    aria-label={isImageGenMode ? 'Turn off Image Mode' : 'Send as text instead'}
                    title={isImageGenMode ? 'Turn off Image Mode' : 'Send as text instead'}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Single Clean Input Row: [+] [Textarea] [Mic] [Send/Stop] */}
            <div className="flex items-end gap-2">
              <div ref={plusMenuContainerRef} className="relative shrink-0 pb-0.5">
                <button
                  type="button"
                  onClick={() => setIsPlusMenuOpen((prev) => !prev)}
                  disabled={isStreaming}
                  aria-label="More options"
                  aria-haspopup="menu"
                  aria-expanded={isPlusMenuOpen}
                  title="Add photo, sketch, file, or toggle Image Mode"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-all cursor-pointer disabled:opacity-45 ${
                    isPlusMenuOpen || effectiveImageGenMode
                      ? 'border-sky-400 bg-sky-50 text-sky-700 dark:border-sky-400/60 dark:bg-[#132238] dark:text-sky-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-400 hover:bg-sky-50/70 hover:text-sky-700 dark:border-slate-700/90 dark:bg-[#131b30] dark:text-slate-300 dark:hover:border-sky-500/50 dark:hover:text-sky-300'
                  }`}
                >
                  <Plus
                    className={`h-4.5 w-4.5 transition-transform duration-200 ${
                      isPlusMenuOpen ? 'rotate-45' : ''
                    }`}
                  />
                </button>

                {isPlusMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Attachment and creation options"
                    className="absolute bottom-full left-0 z-30 mb-2.5 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.16)] dark:border-slate-700/90 dark:bg-[#0f1629] dark:shadow-[0_18px_48px_rgba(0,0,0,0.65)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        if (!quota.isUnlimited && quota.image.isExceeded) {
                          onTriggerLimitAlert({
                            type: 'image',
                            message: `You've used all ${FREE_IMAGE_LIMIT} free image generations & uploads for this 12-hour window.`,
                            resetAt: quota.image.resetAt,
                          });
                          return;
                        }
                        if (attachments.length >= 4) {
                          setVoiceNotice('You can attach up to 4 images per message.');
                          return;
                        }
                        fileInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#18233c] cursor-pointer"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-[#132238] dark:text-sky-400">
                        <ImagePlus className="h-4 w-4" />
                      </span>
                      <span className="flex flex-col">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Upload Photo
                        </span>
                        <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          PNG, JPG, or WebP images
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        setIsSketchModalOpen(true);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#18233c] cursor-pointer"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-[#211736] dark:text-purple-400">
                        <PenTool className="h-4 w-4" />
                      </span>
                      <span className="flex flex-col">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Sketch / Draw
                        </span>
                        <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          Draw a quick idea or plan
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        attachFileInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#18233c] cursor-pointer"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-[#112622] dark:text-emerald-400">
                        <Paperclip className="h-4 w-4" />
                      </span>
                      <span className="flex flex-col">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Attach File
                        </span>
                        <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          Text, code, CSV, JSON, notes
                        </span>
                      </span>
                    </button>

                    <div className="my-1 border-t border-slate-200 dark:border-slate-800" />

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isImageGenMode}
                      onClick={() => {
                        if (isImageGenMode) {
                          setIsImageGenMode(false);
                        } else {
                          setAutoImageSuppressed(false);
                          setIsImageGenMode(true);
                        }
                        setIsPlusMenuOpen(false);
                        textareaRef.current?.focus();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                        isImageGenMode
                          ? 'bg-sky-50 text-sky-900 dark:bg-[#132238] dark:text-sky-100'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#18233c]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-[#1a1c36] dark:text-indigo-400">
                          <Wand2 className="h-4 w-4" />
                        </span>
                        <span className="flex flex-col">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            Generate Image
                          </span>
                          <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                            {isImageGenMode ? 'Active for next message' : 'Or just ask naturally'}
                          </span>
                        </span>
                      </span>
                      {isImageGenMode && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setInput(nextVal);
                  if (!nextVal.trim()) {
                    setAutoImageSuppressed(false);
                    setManualRatioOverride(null);
                  }
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  isImageGenMode
                    ? assistantMode === 'arch'
                      ? 'Describe an interior, exterior facade, colour palette, or 3D render...'
                      : assistantMode === 'teacher'
                      ? 'Describe an educational diagram or science illustration...'
                      : 'Describe an image, concept art, or render to generate...'
                    : assistantMode === 'arch'
                    ? 'Ask Arch & Design Studio anything or describe a space to design...'
                    : assistantMode === 'teacher'
                    ? 'Ask Teacher Studio for notes, worksheets, formulas, or quizzes...'
                    : 'Ask Nexa Arch AI anything — or say "draw..." to create an image...'
                }
                className="max-h-44 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-sm sm:text-[15px] leading-relaxed text-slate-900 placeholder-slate-400 outline-none dark:text-slate-100 dark:placeholder-slate-500"
              />

              <div className="flex shrink-0 items-center gap-1.5 pb-0.5">
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={isStreaming}
                  aria-label={isListening ? 'Stop voice input' : 'Voice input'}
                  title={isListening ? 'Stop voice input' : 'Voice input'}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 ${
                    isListening
                      ? 'border-purple-400 bg-purple-100 text-purple-700 dark:border-purple-500/60 dark:bg-purple-500/20 dark:text-purple-200'
                      : 'border-transparent text-slate-500 hover:bg-slate-100 hover:text-purple-600 dark:text-slate-400 dark:hover:bg-[#131b30] dark:hover:text-purple-300'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-4.5 w-4.5" />
                  ) : (
                    <Mic className="h-4.5 w-4.5" />
                  )}
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
                    aria-label="Stop generating"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submitCurrent}
                    disabled={!input.trim() && attachments.length === 0 && attachedFiles.length === 0}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-sky-500 to-purple-600 text-white shadow-[0_6px_18px_rgba(56,189,248,0.25)] transition-all hover:from-sky-400 hover:to-purple-500 disabled:opacity-35 disabled:shadow-none cursor-pointer shrink-0"
                    aria-label="Send message"
                  >
                    <ArrowUp className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-500">
            {!quota.isUnlimited &&
            effectiveImageGenMode &&
            (quota.image.remaining ?? 0) > 0 &&
            (quota.image.remaining ?? 0) <= 2 ? (
              <span className="tabular-nums text-amber-600 dark:text-amber-400">
                {quota.image.remaining} of {FREE_IMAGE_LIMIT} free image slots left in your 12-hour window.
              </span>
            ) : !quota.isUnlimited &&
              !effectiveImageGenMode &&
              (quota.text.remaining ?? 0) > 0 &&
              (quota.text.remaining ?? 0) <= 5 ? (
              <span className="tabular-nums text-amber-600 dark:text-amber-400">
                {quota.text.remaining} of {FREE_TEXT_LIMIT} free messages left in your 12-hour window.
              </span>
            ) : assistantMode === 'arch' ? (
              'Arch & Design Studio covers Interior & Exterior Design, Colour Selection, and 3D plans. Verify structural specs with a licensed engineer.'
            ) : assistantMode === 'teacher' ? (
              'Teacher Studio assists educators with poetry, prose & literature notes, grammar worksheets, science concepts, and quizzes.'
            ) : (
              'General AI mode assists with study notes, cooking & recipes, movies & series, startup ideas, and everyday productivity.'
            )}
          </p>
        </div>
      </div>

      {/* Interactive Sketch / Draw Modal */}
      <SketchModal
        isOpen={isSketchModalOpen}
        onClose={() => setIsSketchModalOpen(false)}
        onAttach={handleAttachSketch}
      />
    </div>
  );
}
