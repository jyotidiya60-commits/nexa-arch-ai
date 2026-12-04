import { useMemo, useState } from 'react';
import {
  Brain,
  LogIn,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ChatSession, PlanTierId, UserProfile } from '../types/chat';
import { NexaLogo } from './NexaLogo';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  user: UserProfile;
  memoryCount: number;
  onOpenMemory: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenPricing: () => void;
}

const PLAN_LABELS: Record<PlanTierId, string> = {
  free: 'Free Plan',
  pro: 'Pro Plan',
  advanced: 'Advanced Plan',
};

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function Sidebar({
  isOpen,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  user,
  memoryCount,
  onOpenMemory,
  onOpenAuth,
  onSignOut,
  onOpenPricing,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  const initials = useMemo(() => {
    if (!user.isSignedIn || !user.name.trim()) return 'NA';
    const parts = user.name.trim().split(/\s+/);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }, [user]);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-[276px] flex-col border-r border-slate-800/85 bg-[#080C18]/95 backdrop-blur-xl transition-transform duration-200 ease-out lg:static lg:z-auto ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
        aria-label="Workspace sidebar"
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <NexaLogo size="sm" />
            <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap truncate">
              Nexa Arch AI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100 cursor-pointer shrink-0"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4.5 w-4.5 hidden lg:block" />
            <X className="h-4.5 w-4.5 lg:hidden" />
          </button>
        </div>

        {/* New Chat Action */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (window.innerWidth < 1024) onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-gradient-to-r from-sky-500/15 via-indigo-500/15 to-purple-500/15 px-4 py-2.5 text-sm font-semibold text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.12)] transition-all hover:border-sky-400/70 hover:from-sky-500/25 hover:to-purple-500/25 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-sky-400 shrink-0" />
            <span>New Chat</span>
          </button>

          {sessions.length >= 4 && (
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved chats..."
                className="w-full rounded-lg border border-slate-800 bg-slate-900/70 py-2 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none transition-colors focus:border-sky-500/60"
              />
            </div>
          )}
        </div>

        {/* Saved Chat History */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-3">
          <div className="px-2 pb-2 pt-1 text-xs font-medium text-slate-400">
            Chat History
          </div>

          {filteredSessions.length === 0 ? (
            <div className="mx-1 rounded-xl border border-slate-800/70 bg-slate-900/40 p-4 text-left">
              <p className="text-xs font-medium text-slate-300">
                {searchQuery ? 'No matching chats' : 'No saved chats yet'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {searchQuery
                  ? 'Try another architectural term or keyword.'
                  : 'Your exterior, interior, and general AI conversations will appear here.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-1" role="list">
              {filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <li key={session.id}>
                    <div
                      className={`group relative flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                        isActive
                          ? 'border-sky-500/40 bg-slate-800/75 text-slate-100'
                          : 'border-transparent text-slate-400 hover:border-slate-800/80 hover:bg-slate-900/70 hover:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          if (window.innerWidth < 1024) onClose();
                        }}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                      >
                        <MessageSquare
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            isActive ? 'text-sky-400' : 'text-slate-500 group-hover:text-slate-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium leading-snug">
                            {session.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                            <span>{session.messages.length} msgs</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(session.updatedAt)}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 opacity-0 transition-all hover:bg-slate-800 hover:text-rose-400 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                        aria-label={`Delete ${session.title}`}
                        title="Delete conversation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Smart Memory, Upgrade Plan & User Profile Footer */}
        <div className="border-t border-slate-800/85 p-3 space-y-2 bg-[#070B16]/90">
          <button
            type="button"
            onClick={onOpenMemory}
            className="flex w-full items-center justify-between rounded-xl border border-slate-800/85 bg-slate-900/55 px-3.5 py-2 text-left transition-colors hover:border-sky-500/45 hover:bg-slate-900/85 cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Brain className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
                Smart Memory
              </span>
            </div>
            <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
              {memoryCount > 0 ? `${memoryCount} saved` : 'Auto-sync'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenPricing}
            className="flex w-full items-center justify-between rounded-xl border border-purple-500/35 bg-gradient-to-r from-purple-500/12 via-indigo-500/12 to-sky-500/12 px-3.5 py-2.5 text-left transition-all hover:border-purple-400/65 hover:from-purple-500/20 hover:to-sky-500/20 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100 whitespace-nowrap">
                <Sparkles className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                <span>Upgrade Plan</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                Current:{' '}
                {user.isVip
                  ? 'Advanced Plan (VIP Lifetime Free)'
                  : PLAN_LABELS[user.planTier]}
              </div>
            </div>
            <span className="font-mono text-[11px] font-medium text-sky-300 whitespace-nowrap shrink-0">
              {user.isVip ? 'VIP Free' : 'INR Tiers'}
            </span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/55 px-3 py-2.5">
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer group"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-500/35 bg-gradient-to-br from-sky-500/20 to-purple-500/20 font-display text-xs font-semibold text-sky-200">
                {user.isSignedIn ? initials : <UserIcon className="h-4 w-4 text-sky-300" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-100 group-hover:text-sky-300 transition-colors">
                  {user.isSignedIn ? user.name : 'Guest Session'}
                </div>
                <div className="truncate text-xs text-slate-400">
                  {user.isSignedIn ? user.specialty || user.email : 'Sign In / Sign Up'}
                </div>
              </div>
            </button>

            {user.isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sky-400 transition-colors hover:bg-slate-800 hover:text-sky-300 cursor-pointer"
                title="Sign in or sign up"
                aria-label="Sign in or sign up"
              >
                <LogIn className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
