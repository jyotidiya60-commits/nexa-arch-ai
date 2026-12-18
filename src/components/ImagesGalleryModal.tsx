import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Images,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { ChatSession } from '../types/chat';

export interface GalleryImageItem {
  id: string;
  src: string;
  label: string;
  mimeType: string;
  kind: 'generated' | 'uploaded';
  sessionId: string;
  sessionTitle: string;
  createdAt: number;
}

interface ImagesGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  onJumpToSession: (sessionId: string) => void;
}

type GalleryFilter = 'all' | 'generated' | 'uploaded';

export function ImagesGalleryModal({
  isOpen,
  onClose,
  sessions,
  onJumpToSession,
}: ImagesGalleryModalProps) {
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [selected, setSelected] = useState<GalleryImageItem | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);

  const allImages = useMemo<GalleryImageItem[]>(() => {
    const items: GalleryImageItem[] = [];
    for (const session of sessions) {
      for (const msg of session.messages) {
        if (msg.generatedImages) {
          for (const gen of msg.generatedImages) {
            if (!gen.dataUrl) continue;
            items.push({
              id: `gen-${msg.id}-${gen.id}`,
              src: gen.dataUrl,
              label: gen.prompt || 'AI generated render',
              mimeType: gen.mimeType || 'image/webp',
              kind: 'generated',
              sessionId: session.id,
              sessionTitle: session.title,
              createdAt: msg.createdAt,
            });
          }
        }
        if (msg.images) {
          for (const up of msg.images) {
            if (!up.previewUrl) continue;
            items.push({
              id: `up-${msg.id}-${up.id}`,
              src: up.previewUrl,
              label: up.name || 'Uploaded image',
              mimeType: up.mimeType || 'image/jpeg',
              kind: 'uploaded',
              sessionId: session.id,
              sessionTitle: session.title,
              createdAt: msg.createdAt,
            });
          }
        }
      }
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }, [sessions]);

  const counts = useMemo(() => {
    let generated = 0;
    let uploaded = 0;
    for (const item of allImages) {
      if (item.kind === 'generated') generated += 1;
      else uploaded += 1;
    }
    return { all: allImages.length, generated, uploaded };
  }, [allImages]);

  const filtered = useMemo(() => {
    if (filter === 'all') return allImages;
    return allImages.filter((item) => item.kind === filter);
  }, [allImages, filter]);

  if (!isOpen) return null;

  const handleDownload = async (item: GalleryImageItem) => {
    const ext = item.mimeType.includes('png')
      ? 'png'
      : item.mimeType.includes('webp')
      ? 'webp'
      : 'jpg';
    const filename = `nexa-${item.kind}-${Date.now()}.${ext}`;
    const fetchTarget = item.src.startsWith('https://')
      ? `/api/download-image?url=${encodeURIComponent(item.src)}&filename=${encodeURIComponent(filename)}`
      : item.src;
    try {
      const resp = await fetch(fetchTarget);
      if (!resp.ok) throw new Error();
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      const a = document.createElement('a');
      a.href = fetchTarget;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    setDownloadedId(item.id);
    window.setTimeout(() => setDownloadedId((curr) => (curr === item.id ? null : curr)), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-slate-950/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="images-gallery-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setSelected(null);
          onClose();
        }
      }}
    >
      <div className="relative my-auto flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090E1C] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Images className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <div>
              <h2
                id="images-gallery-title"
                className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50"
              >
                Your Images
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {counts.all} {counts.all === 1 ? 'image' : 'images'} across your saved chats
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Filter Tabs */}
            <div
              role="group"
              aria-label="Filter images"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 p-1 text-xs tabular-nums"
            >
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'generated', label: `Generated (${counts.generated})` },
                  { id: 'uploaded', label: `Uploaded (${counts.uploaded})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setSelected(null);
                  }}
                  aria-pressed={filter === tab.id}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-sky-300'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelected(null);
                onClose();
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
              aria-label="Close image gallery"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {selected ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300 cursor-pointer"
                >
                  ← Back to gallery
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToSession(selected.sessionId);
                      setSelected(null);
                      onClose();
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(selected)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 dark:bg-sky-500 px-3 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 cursor-pointer whitespace-nowrap"
                  >
                    {downloadedId === selected.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Downloaded</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        <span>{selected.kind === 'generated' ? 'Download HD' : 'Download'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#060913] p-2">
                <img
                  src={selected.src}
                  alt={selected.label}
                  referrerPolicy="no-referrer"
                  className="max-h-[54vh] w-auto rounded-lg object-contain"
                />
              </div>

              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selected.label}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {selected.kind === 'generated' ? 'AI Generated' : 'Uploaded'} · {selected.sessionTitle} ·{' '}
                  {new Date(selected.createdAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </p>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400">
                <ImageIcon className="h-6 w-6" />
              </div>
              <p className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {filter === 'all'
                  ? 'No images yet'
                  : filter === 'generated'
                  ? 'No generated renders yet'
                  : 'No uploaded photos yet'}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {filter === 'uploaded'
                  ? 'Upload room, building, or reference photos in any chat to review them here.'
                  : 'Use "Generate Image" or attach photos in the chat composer—every image automatically appears in your gallery.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Back to workspace
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 transition-colors hover:border-sky-400/60 dark:hover:border-sky-500/50"
                >
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200/70 dark:bg-[#060913] cursor-pointer"
                  >
                    <img
                      src={item.src}
                      alt={item.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </button>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {item.label}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.kind === 'generated' ? (
                          <Wand2 className="h-3 w-3 shrink-0 text-sky-500 dark:text-sky-400" />
                        ) : (
                          <Upload className="h-3 w-3 shrink-0 text-purple-500 dark:text-purple-400" />
                        )}
                        <span>{item.kind === 'generated' ? 'Generated' : 'Uploaded'}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(item.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                      aria-label={`Download ${item.label}`}
                      title="Download image"
                    >
                      {downloadedId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
