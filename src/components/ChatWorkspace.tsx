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
  Compass,
  Copy,
  Download,
  Feather,
  Film,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  ImagePlus,
  Lightbulb,
  Mic,
  MicOff,
  PanelLeftOpen,
  PenTool,
  RotateCcw,
  Sofa,
  Sparkles,
  Square,
  Trees,
  Wand2,
  X,
} from 'lucide-react';
import {
  QUICK_START_PROMPTS_BY_MODE,
  type AssistantMode,
  type AttachmentImage,
  type ChatMessage,
  type QuickStartPrompt,
  type UserProfile,
} from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NexaLogo } from './NexaLogo';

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

interface ChatWorkspaceProps {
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
    generateImageMode?: boolean,
    modeOverride?: AssistantMode
  ) => void;
  onOpenQuickStartCard: (title: string, greeting: string) => void;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  user: UserProfile;
  onOpenAuth: () => void;
  onOpenPricing: () => void;
}

function getCategoryIcon(category: QuickStartPrompt['category']) {
  switch (category) {
    case 'student':
      return <GraduationCap className="h-4.5 w-4.5 text-sky-400" />;
    case 'movies':
      return <Film className="h-4.5 w-4.5 text-purple-400" />;
    case 'health':
      return <HeartPulse className="h-4.5 w-4.5 text-emerald-400" />;
    case 'startup':
      return <Lightbulb className="h-4.5 w-4.5 text-cyan-400" />;
    case 'exterior':
      return <Building2 className="h-4.5 w-4.5 text-sky-400" />;
    case 'interior':
      return <Sofa className="h-4.5 w-4.5 text-purple-400" />;
    case 'floorplan':
      return <Box className="h-4.5 w-4.5 text-indigo-400" />;
    case 'landscape':
      return <Trees className="h-4.5 w-4.5 text-cyan-400" />;
    case 'poetry':
      return <Feather className="h-4.5 w-4.5 text-amber-400" />;
    case 'prose':
      return <BookOpen className="h-4.5 w-4.5 text-sky-400" />;
    case 'grammar':
      return <PenTool className="h-4.5 w-4.5 text-purple-400" />;
    case 'science':
    default:
      return <FlaskConical className="h-4.5 w-4.5 text-emerald-400" />;
  }
}

function GeneratedRenderCard({
  genImg,
  index,
}: {
  genImg: { id: string; mimeType: string; dataUrl: string; prompt: string };
  index: number;
}) {
  const [srcUrl, setSrcUrl] = useState(genImg.dataUrl);
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'done'>('idle');

  useEffect(() => {
    setSrcUrl(genImg.dataUrl);
    setLoadState('loading');
  }, [genImg.dataUrl]);

  const handleDownload = async () => {
    if (downloadState === 'downloading') return;
    setDownloadState('downloading');
    const ext = genImg.mimeType.includes('png')
      ? 'png'
      : genImg.mimeType.includes('webp') || srcUrl.toLowerCase().includes('.webp')
      ? 'webp'
      : 'jpg';
    const filename = `nexa-arch-render-${Date.now()}-${index + 1}.${ext}`;

    try {
      const resp = await fetch(srcUrl);
      if (!resp.ok) throw new Error('Direct fetch failed');
      const blob = await resp.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
      setDownloadState('done');
      setTimeout(() => setDownloadState('idle'), 2000);
    } catch {
      const link = document.createElement('a');
      link.href = srcUrl.startsWith('https://')
        ? `/api/download-image?url=${encodeURIComponent(srcUrl)}&filename=${encodeURIComponent(filename)}`
        : srcUrl;
      link.download = filename;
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
    <div className="overflow-hidden rounded-xl border border-slate-700/75 bg-slate-950/75">
      <div className="relative min-h-[280px] sm:min-h-[340px] w-full bg-[#060913] flex items-center justify-center">
        {loadState === 'loading' && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#080E1F] via-[#0D132B] to-[#080E1F] p-6">
            <div className="h-full w-full max-w-sm space-y-3 flex flex-col items-center justify-center">
              <div className="h-10 w-10 rounded-xl border border-sky-500/40 bg-sky-500/10 flex items-center justify-center shadow-[0_0_24px_rgba(56,189,248,0.2)]">
                <Wand2 className="h-5 w-5 text-sky-400 animate-pulse" />
              </div>
              <div className="w-48 h-2 rounded-full bg-slate-800/90 overflow-hidden">
                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-sky-400 to-purple-500 animate-pulse" />
              </div>
              <p className="text-xs font-medium text-slate-300">
                Rendering architectural visualization...
              </p>
            </div>
          </div>
        )}

        {loadState === 'error' ? (
          <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="h-6 w-6 text-rose-400" />
            <p className="text-xs text-slate-300">
              Image preview took too long or failed to load.
            </p>
            <button
              type="button"
              onClick={handleReloadImage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry render</span>
            </button>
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

      <div className="flex items-center justify-between gap-3 border-t border-slate-800/80 bg-slate-900/75 px-3.5 py-2.5">
        <span className="truncate text-xs text-slate-400">
          AI Architectural Render
        </span>
        <button
          type="button"
          onClick={handleDownload}
          disabled={loadState !== 'loaded' || downloadState === 'downloading'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:border-sky-400/70 hover:bg-sky-500/25 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
        >
          {downloadState === 'done' ? (
            <>
              <Check className="h-3.5 w-3.5 text-sky-300" />
              <span>Downloaded</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" />
              <span>{downloadState === 'downloading' ? 'Downloading...' : 'Download Image'}</span>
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
  user,
  onOpenAuth,
  onOpenPricing,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentImage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isImageGenMode, setIsImageGenMode] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAutoScrollPinnedRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const lastMessage = messages[messages.length - 1];
  const lastContentLength = lastMessage?.content?.length ?? 0;
  const lastGenImagesCount = lastMessage?.generatedImages?.length ?? 0;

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
  }, [messages.length, lastContentLength, lastGenImagesCount, isStreaming]);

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
    const limited = validFiles.slice(0, 4 - attachments.length);
    const converted = await Promise.all(limited.map(fileToAttachment));
    setAttachments((prev) => [...prev, ...converted].slice(0, 4));
    setVoiceNotice(null);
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

  const submitCurrent = () => {
    if (isStreaming) return;
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }

    const promptText =
      trimmed ||
      (isImageGenMode
        ? 'Generate a refined architectural visualization based on this reference.'
        : 'Analyze this architectural or interior photo and provide detailed design improvements.');

    isAutoScrollPinnedRef.current = true;
    onSendMessage(promptText, attachments, isImageGenMode);
    setInput('');
    setAttachments([]);
    setVoiceNotice(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrent();
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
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
      <header className="relative z-10 border-b border-slate-800/75 bg-[#060913]/80 backdrop-blur-md">
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            {!isSidebarOpen && (
              <button
                type="button"
                onClick={onOpenSidebar}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-300 transition-colors hover:border-sky-500/45 hover:text-sky-300 cursor-pointer shrink-0"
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
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-300 transition-colors hover:border-sky-500/45 hover:text-sky-300 cursor-pointer shrink-0 lg:hidden"
                aria-label="Open navigation"
              >
                <PanelLeftOpen className="h-4.5 w-4.5" />
              </button>
            )}

            <div className="flex items-center gap-2.5 min-w-0">
              <NexaLogo size="sm" />
              <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
                Nexa Arch AI
              </span>
              {(!isEmpty || hasOpenModal) && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300 cursor-pointer whitespace-nowrap shrink-0"
                  aria-label="Back to Home"
                  title="Back to Home"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span>Back</span>
                </button>
              )}
            </div>
          </div>

          {/* Center Segmented Pill Mode Toggle (Desktop / Tablet) */}
          <div
            role="group"
            aria-label="AI Studio Mode"
            className="hidden md:inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-[#0A1022]/90 p-1 shadow-[0_0_24px_rgba(56,189,248,0.12)]"
          >
            <button
              type="button"
              onClick={() => onChangeMode('general')}
              aria-pressed={assistantMode === 'general'}
              title="All-in-one smart assistant"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'general'
                  ? 'border border-purple-400/55 bg-gradient-to-r from-purple-500/25 via-indigo-500/20 to-sky-500/25 text-purple-100 shadow-[0_0_18px_rgba(168,85,247,0.3)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'general' ? 'text-purple-300' : 'text-slate-400'
                }`}
              />
              <span>General AI</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('arch')}
              aria-pressed={assistantMode === 'arch'}
              title="Specializing in Exterior, Interior & 3D Architecture"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'arch'
                  ? 'border border-sky-400/55 bg-gradient-to-r from-sky-500/25 via-indigo-500/20 to-purple-500/25 text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.3)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'arch' ? 'text-sky-300' : 'text-slate-400'
                }`}
              />
              <span>Arch & Design Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('teacher')}
              aria-pressed={assistantMode === 'teacher'}
              title="Dedicated studio for teachers & educators"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'teacher'
                  ? 'border border-emerald-400/55 bg-gradient-to-r from-emerald-500/25 via-teal-500/20 to-sky-500/25 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.28)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <GraduationCap
                className={`h-3.5 w-3.5 shrink-0 ${
                  assistantMode === 'teacher' ? 'text-emerald-300' : 'text-slate-400'
                }`}
              />
              <span>Teacher Studio</span>
            </button>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={user.isSignedIn || user.isVip ? onOpenPricing : onOpenAuth}
              className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/75 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-500/50 hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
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

        {/* Mobile Mode Switcher Row */}
        <div className="flex md:hidden justify-center border-t border-slate-800/60 px-3 py-2">
          <div
            role="group"
            aria-label="AI Studio Mode Mobile"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-slate-700/80 bg-[#0A1022]/90 p-1 shadow-[0_0_20px_rgba(56,189,248,0.1)]"
          >
            <button
              type="button"
              onClick={() => onChangeMode('general')}
              aria-pressed={assistantMode === 'general'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'general'
                  ? 'border border-purple-400/55 bg-gradient-to-r from-purple-500/25 to-sky-500/25 text-purple-100 shadow-[0_0_14px_rgba(168,85,247,0.28)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>General AI</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('arch')}
              aria-pressed={assistantMode === 'arch'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'arch'
                  ? 'border border-sky-400/55 bg-gradient-to-r from-sky-500/25 to-purple-500/25 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.28)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass className="h-3 w-3 shrink-0" />
              <span>Arch & Design Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('teacher')}
              aria-pressed={assistantMode === 'teacher'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                assistantMode === 'teacher'
                  ? 'border border-emerald-400/55 bg-gradient-to-r from-emerald-500/25 to-sky-500/25 text-emerald-100 shadow-[0_0_14px_rgba(16,185,129,0.28)]'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <GraduationCap className="h-3 w-3 shrink-0" />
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

            <h1 className="mt-6 text-center font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-50 [text-wrap:balance]">
              {assistantMode === 'arch'
                ? 'Design Spaces & Solve Complex Ideas'
                : assistantMode === 'teacher'
                ? 'Teach Smarter, Inspire Students & Save Prep Time'
                : 'Think Smarter, Learn Faster & Create'}
            </h1>
            <p className="mt-3 max-w-xl text-center text-sm sm:text-base leading-relaxed text-slate-400 transition-opacity duration-200">
              {assistantMode === 'arch'
                ? 'Specializing in Exterior Design, Interior Architecture, and 3D spatial layouts—with photo critique and instant visual renders.'
                : assistantMode === 'teacher'
                ? 'Dedicated teaching studio for poetry & prose analysis, grammar worksheets, science concepts, lesson plans, and classroom quizzes.'
                : 'Your all-in-one smart AI assistant for student exam prep, coding, movies & series, health guidance, and creative startup ideas.'}
            </p>

            {/* Quick-start Prompt Cards */}
            <div className="mt-9 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2">
              {QUICK_START_PROMPTS_BY_MODE[assistantMode].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    isAutoScrollPinnedRef.current = true;
                    onOpenQuickStartCard(item.title, item.greeting);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  className="group flex flex-col items-start rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4.5 text-left transition-all hover:border-sky-500/50 hover:bg-slate-900/85 hover:shadow-[0_0_26px_rgba(56,189,248,0.1)] cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-[#070B16] group-hover:border-sky-500/35">
                      {getCategoryIcon(item.category)}
                    </div>
                    <span className="font-display text-sm font-semibold text-slate-100 group-hover:text-sky-200 transition-colors">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                    {item.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-7 py-7 pb-10">
            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[78%] space-y-2.5 rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/14 via-indigo-500/10 to-purple-500/14 px-4.5 py-3.5 text-slate-100 shadow-[0_8px_30px_rgba(0,0,0,0.28)]">
                      {msg.images && msg.images.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {msg.images.map((img) => (
                            <div
                              key={img.id}
                              className="overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950/70"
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
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-100">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <div className="mt-0.5 shrink-0">
                    <NexaLogo size="sm" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-display font-semibold text-slate-200">
                        Nexa Arch AI
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {msg.isError ? (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                          <div className="flex-1">
                            <p>{msg.content}</p>
                            {isLast && !isStreaming && (
                              <button
                                type="button"
                                onClick={onRetryLast}
                                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Retry response</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/45 px-4.5 py-4">
                        {msg.generatedImages && msg.generatedImages.length > 0 && (
                          <div className="mb-4 space-y-3">
                            {msg.generatedImages.map((genImg, imgIdx) => (
                              <GeneratedRenderCard key={genImg.id} genImg={genImg} index={imgIdx} />
                            ))}
                          </div>
                        )}

                        {msg.isGeneratingImage && (!msg.generatedImages || msg.generatedImages.length === 0) ? (
                          <div className="mb-1 overflow-hidden rounded-xl border border-slate-700/75 bg-gradient-to-br from-[#080E1F] via-[#0D132B] to-[#080E1F] p-8">
                            <div className="mx-auto flex max-w-sm flex-col items-center justify-center gap-3 text-center">
                              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 shadow-[0_0_24px_rgba(56,189,248,0.2)]">
                                <Wand2 className="h-5 w-5 text-sky-400 animate-pulse" />
                              </div>
                              <p className="text-sm font-medium text-slate-200">
                                Rendering your design...
                              </p>
                              <div className="h-2 w-48 overflow-hidden rounded-full bg-slate-800/90">
                                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-sky-400 to-purple-500 animate-pulse" />
                              </div>
                              {msg.renderStatus && (
                                <p className="text-xs text-slate-400 tabular-nums">
                                  {msg.renderStatus}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : msg.content ? (
                          <div>
                            <MarkdownRenderer content={msg.content} />
                            {isLast && isStreaming && (
                              <span
                                className="mt-1.5 inline-block h-4 w-1.5 rounded-full bg-sky-400 animate-pulse align-middle"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        ) : isLast && isStreaming ? (
                          <div className="flex items-center gap-2 text-sm text-slate-400">
                            <span className="inline-block h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
                            <span>
                              {isImageGenMode ? 'Rendering your design...' : 'Designing response...'}
                            </span>
                          </div>
                        ) : (
                          <p className="text-sm text-rose-300">
                            Response generation stopped before text was received.
                          </p>
                        )}

                        {msg.content && !(isLast && isStreaming) && (
                          <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-800/70 pt-2.5">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-sky-300 cursor-pointer whitespace-nowrap"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-sky-400" />
                                  <span className="text-sky-300">Copied response</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy response</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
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
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
          <div className="rounded-2xl border border-dashed border-sky-400 bg-slate-900/90 px-8 py-6 text-center shadow-2xl">
            <ImagePlus className="mx-auto h-8 w-8 text-sky-400" />
            <p className="mt-2 font-display text-base font-semibold text-slate-100">
              Drop room or building photos here
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Nexa Arch AI will inspect proportions, lighting, and materials
            </p>
          </div>
        </div>
      )}

      {/* Prompt Composer Footer */}
      <div className="relative z-10 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-3xl">

          {voiceNotice && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 text-xs text-slate-300">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isListening && (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-purple-500/45 bg-purple-500/10 px-3.5 py-2 text-xs text-purple-200">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-purple-400 animate-pulse" />
                <span>Listening for voice prompt... Speak naturally.</span>
              </div>
              <button
                type="button"
                onClick={handleToggleVoice}
                className="font-semibold text-purple-300 hover:text-purple-100 cursor-pointer whitespace-nowrap"
              >
                Stop mic
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-[#0B1020]/95 p-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition-colors focus-within:border-sky-500/60 focus-within:shadow-[0_0_28px_rgba(56,189,248,0.14)]">
            {/* Attached Photo Thumbnails */}
            {attachments.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2 px-1.5 pt-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-700 bg-slate-900"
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
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/85 text-slate-200 hover:bg-rose-500 cursor-pointer"
                      aria-label={`Remove ${att.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isImageGenMode
                  ? assistantMode === 'arch'
                    ? 'Describe an exterior facade, luxury interior, or 3D architectural render to generate...'
                    : assistantMode === 'teacher'
                    ? 'Describe an educational diagram, science illustration, or classroom visual to generate...'
                    : 'Describe a scene, concept art, product visual, or architectural render to generate...'
                  : assistantMode === 'arch'
                  ? 'Ask Arch & Design Studio about facades, luxury interiors, 3D floor plans, or upload a photo...'
                  : assistantMode === 'teacher'
                  ? 'Ask Teacher Studio for poetry analysis, prose notes, grammar worksheets, or science quizzes...'
                  : 'Ask General AI anything — study notes, coding, movies & series, startup ideas, or daily tasks...'
              }
              className="max-h-44 w-full resize-none bg-transparent px-2.5 py-2 text-sm sm:text-[15px] leading-relaxed text-slate-100 placeholder-slate-500 outline-none"
            />

            <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={attachments.length >= 4 || isStreaming}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/45 hover:text-sky-300 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  title="Upload room or building photo"
                >
                  <ImagePlus className="h-4 w-4 text-sky-400 shrink-0" />
                  <span className="hidden sm:inline">Upload Photo</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={isStreaming}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isListening
                      ? 'border-purple-500/60 bg-purple-500/20 text-purple-200'
                      : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-purple-500/45 hover:text-purple-300'
                  }`}
                  title={isListening ? 'Stop voice input' : 'Voice input'}
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4 text-purple-300 shrink-0" />
                  ) : (
                    <Mic className="h-4 w-4 text-purple-400 shrink-0" />
                  )}
                  <span className="hidden sm:inline">{isListening ? 'Listening' : 'Voice'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsImageGenMode((prev) => !prev)}
                  disabled={isStreaming}
                  aria-pressed={isImageGenMode}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                    isImageGenMode
                      ? 'border-sky-400/70 bg-gradient-to-r from-sky-500/20 to-purple-500/20 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.2)]'
                      : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-sky-500/45 hover:text-sky-300'
                  }`}
                  title="Toggle AI architectural image generation"
                >
                  <Wand2
                    className={`h-4 w-4 shrink-0 ${
                      isImageGenMode ? 'text-sky-300' : 'text-indigo-400'
                    }`}
                  />
                  <span>Generate Image</span>
                </button>
              </div>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
                  aria-label="Stop generating"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submitCurrent}
                  disabled={!input.trim() && attachments.length === 0}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 text-white shadow-[0_0_18px_rgba(56,189,248,0.28)] transition-all hover:from-sky-400 hover:to-purple-500 disabled:opacity-35 disabled:shadow-none cursor-pointer shrink-0"
                  aria-label="Send message"
                >
                  <ArrowUp className="h-4.5 w-4.5" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-500">
            {assistantMode === 'arch'
              ? 'Arch & Design Studio specializes in Exterior, Interior & 3D Architecture. Verify structural specs with a licensed engineer.'
              : assistantMode === 'teacher'
              ? 'Teacher Studio assists educators with poetry, prose & literature notes, grammar worksheets, science concepts, and quizzes.'
              : 'General AI mode assists with study notes, coding, movies & series, startup ideas, and everyday productivity.'}
          </p>
        </div>
      </div>
    </div>
  );
}
