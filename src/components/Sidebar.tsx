import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Images,
  LogIn,
  LogOut,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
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
  imageCount: number;
  onOpenMemory: () => void;
  onOpenImages: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenPricing: () => void;
}

const PLAN_SHORT_LABELS: Record<PlanTierId, string> = {
  free: 'Free',
  pro: 'Pro',
  advanced: 'Studio',
};

function getMatchSnippet(session: ChatSession, query: string): string | null {
  if (!query) return null;
  if (session.title.toLowerCase().includes(query)) return null;
  const hit = session.messages.find((m) => m.content.toLowerCase().includes(query));
  if (!hit) return null;
  const clean = hit.content.replace(/\s+/g, ' ').trim();
  const idx = clean.toLowerCase().indexOf(query);
  if (idx < 0) return clean.slice(0, 64);
  const start = Math.max(0, idx - 18);
  const snippet = clean.slice(start, start + 68);
  return start > 0 ? `…${snippet}` : snippet;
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
  imageCount,
  onOpenMemory,
  onOpenImages,
  onOpenSettings,
  onOpenAuth,
  onSignOut,
  onOpenPricing,
}: SidebarProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSearchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isSearchOpen]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSessions = useMemo(() => {
    if (!normalizedQuery) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(normalizedQuery) ||
        s.messages.some((m) => m.content.toLowerCase().includes(normalizedQuery))
    );
  }, [sessions, normalizedQuery]);

  const initials = useMemo(() => {
    if (!user.isSignedIn || !user.name.trim()) return 'NA';
    const parts = user.name.trim().split(/\s+/);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }, [user]);

  const closeOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  const handleToggleSearch = () => {
    if (isSearchOpen) {
      if (searchQuery.trim()) {
        setSearchQuery('');
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else {
        setIsSearchOpen(false);
      }
    } else {
      setIsSearchOpen(true);
    }
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/45 dark:bg-slate-950/70 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-[264px] flex-col border-r border-slate-200/90 bg-slate-100/95 text-slate-800 backdrop-blur-xl transition-transform duration-200 ease-out dark:border-slate-800/85 dark:bg-[#080C18]/95 dark:text-slate-100 lg:static lg:z-auto ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
        aria-label="Workspace sidebar"
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between px-3.5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <NexaLogo size="sm" />
            <span className="font-display text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              Nexa Arch AI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/75 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/75 dark:hover:text-slate-100 cursor-pointer shrink-0"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4.5 w-4.5 hidden lg:block" />
            <X className="h-4.5 w-4.5 lg:hidden" />
          </button>
        </div>

        {/* Primary Flat Navigation */}
        <nav className="px-2.5 pt-1 pb-1.5 space-y-0.5" aria-label="Sidebar actions">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              closeOnMobile();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-medium text-slate-800 transition-colors hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-100 dark:hover:bg-slate-800/65 dark:hover:text-white cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSearch}
            aria-expanded={isSearchOpen}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isSearchOpen
                ? 'bg-slate-200/75 text-slate-950 dark:bg-slate-800/70 dark:text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800/65 dark:hover:text-white'
            }`}
          >
            <Search className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>Search Chats</span>
          </button>

          {isSearchOpen && (
            <div className="px-0.5 py-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      if (searchQuery) {
                        setSearchQuery('');
                      } else {
                        setIsSearchOpen(false);
                      }
                    }
                  }}
                  placeholder="Filter by title or message..."
                  aria-label="Search chat history"
                  className="w-full rounded-lg border border-slate-300/90 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-sky-500/60"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (searchQuery) {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    } else {
                      setIsSearchOpen(false);
                    }
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={searchQuery ? 'Clear search' : 'Close search'}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenImages();
              closeOnMobile();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800/65 dark:hover:text-white cursor-pointer whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Images className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="truncate">Your Images</span>
            </span>
            {imageCount > 0 && (
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {imageCount}
              </span>
            )}
          </button>
        </nav>

        {/* Clean Flat Chat History */}
        <div className="flex-1 overflow-y-auto px-2.5 pt-3 pb-3">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-slate-500 dark:text-slate-400 tabular-nums">
            {normalizedQuery
              ? `Results (${filteredSessions.length})`
              : 'Chat History'}
          </div>

          {filteredSessions.length === 0 ? (
            <p className="px-2.5 py-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {normalizedQuery
                ? 'No matching conversations found.'
                : 'Your conversations will appear here.'}
            </p>
          ) : (
            <ul className="space-y-0.5" role="list">
              {filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const snippet = getMatchSnippet(session, normalizedQuery);
                return (
                  <li key={session.id}>
                    <div
                      className={`group relative flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                        isActive
                          ? 'bg-slate-200/85 text-slate-950 dark:bg-slate-800/80 dark:text-slate-50'
                          : 'text-slate-700 hover:bg-slate-200/55 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/45 dark:hover:text-slate-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          closeOnMobile();
                        }}
                        className="min-w-0 flex-1 py-0.5 text-left cursor-pointer"
                        title={session.title}
                      >
                        <div
                          className={`truncate text-[13.5px] leading-snug ${
                            isActive ? 'font-medium' : 'font-normal'
                          }`}
                        >
                          {session.title}
                        </div>
                        {snippet && (
                          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {snippet}
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-70 transition-opacity hover:text-rose-600 focus:opacity-100 dark:text-slate-500 dark:hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                        aria-label={`Delete ${session.title}`}
                        title="Delete chat"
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

        {/* Clean Flat Bottom Footer */}
        <div className="border-t border-slate-200/90 px-2.5 py-2.5 space-y-0.5 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => {
              onOpenMemory();
              closeOnMobile();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/65 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Brain className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="truncate">Smart Memory</span>
            </span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {memoryCount > 0 ? memoryCount : 'Auto'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenPricing();
              closeOnMobile();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/65 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="truncate">Upgrade Plan</span>
            </span>
            <span
              className={`text-[11px] font-medium shrink-0 ${
                user.isVip
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {user.isVip ? 'VIP' : PLAN_SHORT_LABELS[user.planTier]}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              closeOnMobile();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/65 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Settings className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>Settings</span>
          </button>

          <div className="my-1.5 h-px bg-slate-200/80 dark:bg-slate-800/75" />

          <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800/55">
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                closeOnMobile();
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 font-display text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-sky-200">
                {user.isSignedIn ? (
                  initials
                ) : (
                  <UserIcon className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                  {user.isSignedIn ? user.name : 'Guest Session'}
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user.isSignedIn ? user.specialty || user.email : 'Sign in or sign up'}
                </div>
              </div>
            </button>

            {user.isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-300/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700/70 dark:hover:text-slate-100 cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth();
                  closeOnMobile();
                }}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sky-600 transition-colors hover:bg-slate-300/60 hover:text-sky-700 dark:text-sky-400 dark:hover:bg-slate-700/70 dark:hover:text-sky-300 cursor-pointer"
                title="Sign in or sign up"
                aria-label="Sign in or sign up"
              >
                <LogIn className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
