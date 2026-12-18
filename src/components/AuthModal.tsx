import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  LogOut,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/chat';
import { NexaLogo } from './NexaLogo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  onAuthenticate: (payload: { name: string; email: string; specialty: string }) => void;
  currentUser?: UserProfile;
  onSignOut?: () => void;
}

interface SavedLocalAccount {
  name: string;
  email: string;
  specialty: string;
  lastUsedAt: number;
}

const LOCAL_ACCOUNTS_KEY = 'nexa_arch_profiles_v1';

const SPECIALTY_OPTIONS = [
  'Architecture & Urban Design',
  'Interior Design',
  'Exterior & Facade Design',
  'Real Estate & Homeowner',
  'Student & Exam Prep',
  'Educator & Teacher',
  'Software & General AI',
];

function loadSavedAccounts(): SavedLocalAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedLocalAccount[];
    return Array.isArray(parsed)
      ? parsed.filter((a) => typeof a?.email === 'string' && a.email.includes('@'))
      : [];
  } catch {
    return [];
  }
}

function saveLocalAccount(account: SavedLocalAccount): void {
  try {
    const existing = loadSavedAccounts().filter(
      (a) => a.email.toLowerCase() !== account.email.toLowerCase()
    );
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify([account, ...existing].slice(0, 6)));
  } catch {
    // Ignore storage write errors
  }
}

export function AuthModal({
  isOpen,
  onClose,
  onBackToHome,
  onAuthenticate,
  currentUser,
  onSignOut,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [showSwitchForm, setShowSwitchForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState(SPECIALTY_OPTIONS[0]);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedLocalAccount[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setSavedAccounts(loadSavedAccounts());
    setShowSwitchForm(false);
    setError(null);
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAlreadySignedIn = Boolean(currentUser?.isSignedIn) && !showSwitchForm;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup' && trimmedName.length < 2) {
      setError('Please enter your full name to create an account.');
      return;
    }

    const matchedSaved = savedAccounts.find(
      (a) => a.email.toLowerCase() === trimmedEmail
    );

    const derivedName =
      mode === 'signup'
        ? trimmedName
        : matchedSaved?.name ||
          trimmedEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

    const resolvedSpecialty =
      mode === 'signup' ? specialty : matchedSaved?.specialty || 'Nexa Arch Member';

    saveLocalAccount({
      name: derivedName,
      email: trimmedEmail,
      specialty: resolvedSpecialty,
      lastUsedAt: Date.now(),
    });

    setPassword('');
    onAuthenticate({
      name: derivedName,
      email: trimmedEmail,
      specialty: resolvedSpecialty,
    });
    onClose();
  };

  const handleQuickSignIn = (account: SavedLocalAccount) => {
    saveLocalAccount({ ...account, lastUsedAt: Date.now() });
    onAuthenticate({
      name: account.name,
      email: account.email,
      specialty: account.specialty,
    });
    onClose();
  };

  const initial = (currentUser?.name?.trim()?.[0] || 'N').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_rgba(15,23,42,0.18)] dark:border-slate-800 dark:bg-[#090E1C] dark:shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-500/50 hover:text-sky-700 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            aria-label="Close account dialog"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {isAlreadySignedIn && currentUser ? (
          <div>
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-purple-600 text-lg font-bold text-white shadow-sm">
                {initial}
              </div>
              <div className="min-w-0">
                <h2
                  id="auth-modal-title"
                  className="truncate font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
                >
                  {currentUser.name}
                </h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.email}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Primary Focus</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {currentUser.specialty}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Workspace Plan</span>
                <span className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {currentUser.isVip
                    ? 'VIP Lifetime'
                    : currentUser.planTier === 'free'
                    ? 'Free (40 msgs · 5 images / 12h)'
                    : 'Studio Plan'}
                </span>
              </div>
              <div className="flex items-start gap-2 border-t border-slate-200 pt-2.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Your profile, chat history, saved images, and 12-hour usage limits are stored
                  persistently in this browser.
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => setShowSwitchForm(true)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 cursor-pointer"
              >
                Switch Account
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-[#2a1420] dark:text-rose-200 dark:hover:bg-[#371929] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <NexaLogo size="md" />
              <div>
                <h2
                  id="auth-modal-title"
                  className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
                >
                  {mode === 'signin' ? 'Sign in to Nexa Arch AI' : 'Create your studio account'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Keep your profile, chats, and saved images in this browser
                </p>
              </div>
            </div>

            {savedAccounts.length > 0 && mode === 'signin' && (
              <div className="mt-4">
                <p className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Continue with saved profile
                </p>
                <div className="space-y-1.5">
                  {savedAccounts.slice(0, 2).map((acct) => (
                    <button
                      key={acct.email}
                      type="button"
                      onClick={() => handleQuickSignIn(acct)}
                      className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-sky-400 hover:bg-sky-50/60 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-sky-500/50 dark:hover:bg-[#172236] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-xs font-bold text-white">
                          {(acct.name[0] || 'U').toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {acct.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {acct.email}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-sky-700 dark:text-sky-300 shrink-0">
                        Continue
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mode Switcher */}
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#111827]">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white text-sky-700 shadow-sm dark:bg-slate-800 dark:text-sky-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white text-sky-700 shadow-sm dark:bg-slate-800 dark:text-sky-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Full Name
                  </label>
                  <div className="relative mt-1.5">
                    <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Mehta"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-[#0f172a]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-[#0f172a]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-[#0f172a]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-specialty"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Primary Focus
                  </label>
                  <select
                    id="auth-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100"
                  >
                    {SPECIALTY_OPTIONS.map((opt) => (
                      <option
                        key={opt}
                        value={opt}
                        className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {error && (
                <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="mt-2 w-full rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(56,189,248,0.22)] transition-all hover:from-sky-400 hover:to-purple-500 cursor-pointer"
              >
                {mode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <p className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>
                Saved locally in this browser — your chats, generated images, and 12-hour usage
                limits persist across refreshes. Passwords are never stored.
              </span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
