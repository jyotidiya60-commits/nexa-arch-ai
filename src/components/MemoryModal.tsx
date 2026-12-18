import { useState, type FormEvent } from 'react';
import { ArrowLeft, Brain, Plus, Trash2, X } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../types/chat';

interface MemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  memories: MemoryItem[];
  sessionTitlesById?: Record<string, string>;
  onAddMemory: (fact: string, category: MemoryCategory) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  profile: 'Profile',
  style: 'Design Style',
  study: 'Study & Focus',
  preference: 'Preference',
};

export function MemoryModal({
  isOpen,
  onClose,
  onBackToHome,
  memories,
  sessionTitlesById = {},
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
}: MemoryModalProps) {
  const [newFact, setNewFact] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('preference');

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newFact.trim();
    if (!clean) return;
    onAddMemory(clean, category);
    setNewFact('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-modal-title"
    >
      <div className="relative my-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_rgba(15,23,42,0.18)] dark:border-slate-800 dark:bg-[#090E1C] dark:shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800/80">
          <div>
            <button
              type="button"
              onClick={onBackToHome}
              className="mb-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-500/50 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 dark:border-sky-500/35 dark:bg-sky-500/10">
                <Brain className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />
              </div>
              <div>
                <h2
                  id="memory-modal-title"
                  className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
                >
                  Smart Memory Bank
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Learned from your active chats. Deleting a chat automatically forgets its saved memories.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-100 cursor-pointer"
            aria-label="Close memory modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add Memory Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-2.5">
          <label
            htmlFor="new-memory-input"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Add a personal detail or preference
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              aria-label="Memory category"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-500/65 dark:border-slate-800 dark:bg-[#070B16] dark:text-slate-200"
            >
              <option value="profile">Profile</option>
              <option value="style">Design Style</option>
              <option value="study">Study & Focus</option>
              <option value="preference">Preference</option>
            </select>
            <input
              id="new-memory-input"
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              placeholder="e.g., I love Japandi interiors, or I am preparing for JEE"
              className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-sky-500/65 focus:bg-white dark:border-slate-800 dark:bg-[#070B16] dark:text-slate-100 dark:placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={!newFact.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:from-sky-400 hover:to-purple-500 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
          </div>
        </form>

        {/* Saved Memories List */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pb-2">
            <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              Remembered Facts ({memories.length})
            </span>
            {memories.length > 0 && (
              <button
                type="button"
                onClick={onClearMemories}
                className="text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-300 dark:hover:text-rose-200 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {memories.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800/80 dark:bg-slate-900/45">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No memories saved yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Share your name, favorite design aesthetic, study topics, or preferences in any chat—Nexa Arch AI will remember them automatically.
              </p>
            </div>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-1" role="list">
              {memories.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800/85 dark:bg-slate-900/55"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-900 dark:text-slate-100 leading-snug">
                      {item.fact}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                      <span>{CATEGORY_LABELS[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                      {(() => {
                        const linkedIds =
                          item.sessionIds && item.sessionIds.length > 0
                            ? item.sessionIds
                            : item.sessionId
                            ? [item.sessionId]
                            : [];
                        if (item.source === 'manual') {
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">Manual</span>
                            </>
                          );
                        }
                        if (item.source === 'profile') {
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">Profile</span>
                            </>
                          );
                        }
                        if (linkedIds.length === 1) {
                          const chatTitle = sessionTitlesById[linkedIds[0]];
                          if (!chatTitle) return null;
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[200px]" title={chatTitle}>
                                From: {chatTitle}
                              </span>
                            </>
                          );
                        }
                        if (linkedIds.length > 1) {
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>From {linkedIds.length} active chats</span>
                            </>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(item.id)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-rose-400 cursor-pointer"
                    aria-label={`Remove memory: ${item.fact}`}
                    title="Delete memory"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
