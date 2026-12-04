import { useState, type FormEvent } from 'react';
import { ArrowLeft, Brain, Plus, Trash2, X } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../types/chat';

interface MemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  memories: MemoryItem[];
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-modal-title"
    >
      <div className="relative my-auto w-full max-w-xl rounded-2xl border border-slate-800 bg-[#090E1C] p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <button
              type="button"
              onClick={onBackToHome}
              className="mb-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/10">
                <Brain className="h-4.5 w-4.5 text-sky-400" />
              </div>
              <div>
                <h2
                  id="memory-modal-title"
                  className="font-display text-xl font-semibold tracking-tight text-slate-50"
                >
                  Smart Memory Bank
                </h2>
                <p className="text-xs text-slate-400">
                  Saved locally in your browser and shared automatically with every new chat.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100 cursor-pointer"
            aria-label="Close memory modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add Memory Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-2.5">
          <label htmlFor="new-memory-input" className="block text-xs font-medium text-slate-300">
            Add a personal detail or preference
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              aria-label="Memory category"
              className="rounded-xl border border-slate-800 bg-[#070B16] px-3 py-2.5 text-xs font-medium text-slate-200 outline-none focus:border-sky-500/65"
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
              className="flex-1 rounded-xl border border-slate-800 bg-[#070B16] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500/65"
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
          <div className="flex items-center justify-between text-xs text-slate-400 pb-2">
            <span className="font-medium text-slate-300 tabular-nums">
              Remembered Facts ({memories.length})
            </span>
            {memories.length > 0 && (
              <button
                type="button"
                onClick={onClearMemories}
                className="text-xs font-medium text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {memories.length === 0 ? (
            <div className="rounded-xl border border-slate-800/80 bg-slate-900/45 p-5 text-center">
              <p className="text-sm font-medium text-slate-300">No memories saved yet</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Share your name, favorite design aesthetic, study topics, or preferences in any chat—Nexa Arch AI will remember them automatically.
              </p>
            </div>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-1" role="list">
              {memories.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/85 bg-slate-900/55 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-100 leading-snug">{item.fact}</p>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                      <span>{CATEGORY_LABELS[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(item.id)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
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
