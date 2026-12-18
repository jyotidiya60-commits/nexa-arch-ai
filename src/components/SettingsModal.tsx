import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatSession, PlanTierId, UserProfile } from '../types/chat';
import {
  computeUsageQuota,
  formatCountdown,
  type UsageLog,
} from '../utils/rateLimits';

export type ThemeMode = 'dark' | 'light';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  sessions: ChatSession[];
  usageLog: UsageLog;
  memoryCount: number;
  user: UserProfile;
  onClearAllChats: () => void;
  onOpenPricing: () => void;
}

const PLAN_LABELS: Record<PlanTierId, string> = {
  free: 'Free Plan',
  pro: 'Pro Plan',
  advanced: 'Advanced Plan',
};

function computeLocalStorageKb(): number {
  try {
    let totalBytes = 0;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('nexa_arch_')) {
        const value = localStorage.getItem(key) || '';
        totalBytes += (key.length + value.length) * 2;
      }
    }
    return Math.max(1, Math.round(totalBytes / 1024));
  } catch {
    return 0;
  }
}

export function SettingsModal({
  isOpen,
  onClose,
  theme,
  onChangeTheme,
  sessions,
  usageLog,
  memoryCount,
  user,
  onClearAllChats,
  onOpenPricing,
}: SettingsModalProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  const quota = useMemo(
    () => computeUsageQuota(usageLog, user, now),
    [usageLog, user, now]
  );

  const summary = useMemo(() => {
    let totalMessages = 0;
    let totalGeneratedImages = 0;
    let totalUploadedImages = 0;
    let totalVideos = 0;
    let nonEmptyChats = 0;

    for (const s of sessions) {
      if (s.messages.length > 0) nonEmptyChats += 1;
      for (const m of s.messages) {
        totalMessages += 1;
        if (m.generatedImages && m.generatedImages.length > 0) {
          totalGeneratedImages += m.generatedImages.length;
        }
        if (m.images && m.images.length > 0) {
          totalUploadedImages += m.images.filter((img) => Boolean(img.previewUrl)).length;
        }
        if (m.generatedVideo) {
          totalVideos += 1;
        }
      }
    }

    return {
      nonEmptyChats,
      totalMessages,
      totalImages: totalGeneratedImages + totalUploadedImages,
      totalVideos,
      memoryLimit: 25,
      storageKb: computeLocalStorageKb(),
    };
  }, [sessions]);

  if (!isOpen) return null;

  const handleConfirmClear = () => {
    onClearAllChats();
    setConfirmingClear(false);
    setClearedNotice(true);
    window.setTimeout(() => setClearedNotice(false), 2600);
  };

  const msgPercent = quota.text.limit
    ? Math.min(100, Math.round((quota.text.used / quota.text.limit) * 100))
    : Math.min(100, Math.max(8, quota.text.used * 4));

  const imgPercent = quota.image.limit
    ? Math.min(100, Math.round((quota.image.used / quota.image.limit) * 100))
    : Math.min(100, Math.max(8, quota.image.used * 14));

  const memPercent = Math.min(100, Math.round((memoryCount / summary.memoryLimit) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-slate-950/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setConfirmingClear(false);
          onClose();
        }
      }}
    >
      <div className="relative my-auto w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090E1C] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-slate-600 dark:text-slate-300" />
            <h2
              id="settings-modal-title"
              className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50"
            >
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmingClear(false);
              onClose();
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            aria-label="Close settings"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Appearance / Theme Toggle */}
          <section className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Appearance
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Switch between light and dark workspace themes.
              </p>
            </div>
            <div
              role="group"
              aria-label="Theme mode"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 p-1 shrink-0"
            >
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                aria-pressed={theme === 'light'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-slate-800 text-sky-300 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </section>

          <div className="h-px bg-slate-200 dark:bg-slate-800/80" />

          {/* Usage & Limits Tracker (12-Hour Rolling Window) */}
          <section>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Usage & Limits
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPricing();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {user.isVip
                    ? 'VIP Lifetime'
                    : `${PLAN_LABELS[user.planTier]} · Manage`}
                </span>
              </button>
            </div>

            {!quota.isUnlimited && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Free plan limits reset automatically on a 12-hour rolling window.
              </p>
            )}

            <div className="mt-4 space-y-3.5">
              {/* 12h Text Messages */}
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    Text messages (12h window)
                  </span>
                  <span
                    className={`font-mono font-medium ${
                      quota.text.isExceeded
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {quota.text.limit !== null
                      ? `${quota.text.used} / ${quota.text.limit}`
                      : `${quota.text.used} · Unlimited`}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      quota.isUnlimited
                        ? 'bg-emerald-500'
                        : quota.text.isExceeded
                        ? 'bg-rose-500'
                        : msgPercent > 80
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                    }`}
                    style={{ width: `${msgPercent}%` }}
                  />
                </div>
                {quota.text.isExceeded && quota.text.resetAt && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>Next message slot opens in {formatCountdown(quota.text.resetAt, now)}</span>
                  </p>
                )}
              </div>

              {/* 12h Image Generations & Uploads */}
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    Images & uploads (12h window)
                  </span>
                  <span
                    className={`font-mono font-medium ${
                      quota.image.isExceeded
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {quota.image.limit !== null
                      ? `${quota.image.used} / ${quota.image.limit}`
                      : `${quota.image.used} · Unlimited`}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      quota.isUnlimited
                        ? 'bg-emerald-500'
                        : quota.image.isExceeded
                        ? 'bg-rose-500'
                        : imgPercent >= 80
                        ? 'bg-amber-500'
                        : 'bg-purple-500'
                    }`}
                    style={{ width: `${imgPercent}%` }}
                  />
                </div>
                {quota.image.isExceeded && quota.image.resetAt && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>Next image slot opens in {formatCountdown(quota.image.resetAt, now)}</span>
                  </p>
                )}
              </div>

              {/* Smart Memory Slots */}
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">Smart Memory bank</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {memoryCount} / {summary.memoryLimit}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                    style={{ width: `${memPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Quiet Summary Stats Row */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 dark:border-slate-800/70 pt-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{summary.nonEmptyChats} saved chats</span>
              <span aria-hidden="true">·</span>
              <span>{summary.totalMessages} messages</span>
              <span aria-hidden="true">·</span>
              <span>{summary.totalImages} images</span>
              {summary.totalVideos > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{summary.totalVideos} videos</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{summary.storageKb} KB stored locally</span>
            </div>
          </section>

          <div className="h-px bg-slate-200 dark:bg-slate-800/80" />

          {/* Clear Chat History */}
          <section>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Clear Chat History
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Remove saved conversations and their linked Smart Memories from this browser. Rate-limit timers remain unchanged.
                </p>
              </div>
              {!confirmingClear && (
                <button
                  type="button"
                  disabled={summary.nonEmptyChats === 0}
                  onClick={() => setConfirmingClear(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-3 text-xs font-semibold text-rose-600 dark:text-rose-300 transition-colors hover:bg-rose-100 dark:hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear All</span>
                </button>
              )}
            </div>

            {confirmingClear && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5">
                <span className="text-xs font-medium text-rose-700 dark:text-rose-200 tabular-nums">
                  Delete {summary.nonEmptyChats} saved {summary.nonEmptyChats === 1 ? 'chat' : 'chats'}? This cannot be undone.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmingClear(false)}
                    className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClear}
                    className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    Delete All
                  </button>
                </div>
              </div>
            )}

            {clearedNotice && (
              <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                <span>All chat history has been cleared.</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
