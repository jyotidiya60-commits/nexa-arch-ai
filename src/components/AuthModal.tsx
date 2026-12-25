import { useEffect, useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Loader2,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import type { UserProfile } from '../types/chat';
import { NexaLogo } from './NexaLogo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  onGoogleAuthenticated: (firebaseUser: User) => Promise<void> | void;
  currentUser?: UserProfile;
  isCloudSyncing?: boolean;
  cloudSyncError?: string | null;
  onSignOut?: () => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

function formatGoogleAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in window was closed before completing. Click the button again whenever you are ready.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This preview domain is not yet authorized in Firebase Auth. Please add this domain under Firebase Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google. Check your connection and try again.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Could not sign in with Google right now. Please try again.';
}

export function AuthModal({
  isOpen,
  onClose,
  onBackToHome,
  onGoogleAuthenticated,
  currentUser,
  isCloudSyncing = false,
  cloudSyncError = null,
  onSignOut,
}: AuthModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAlreadySignedIn = Boolean(currentUser?.isSignedIn && currentUser?.uid);
  const initial = (currentUser?.name?.trim()?.[0] || 'N').toUpperCase();

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      await onGoogleAuthenticated(credential.user);
      onClose();
    } catch (err) {
      setError(formatGoogleAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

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
              {currentUser.photoUrl ? (
                <img
                  src={currentUser.photoUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-purple-600 text-lg font-bold text-white shadow-sm">
                  {initial}
                </div>
              )}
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
              <div className="flex items-start gap-2 border-t border-slate-200 pt-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <Cloud
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    isCloudSyncing
                      ? 'animate-pulse text-sky-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
                <span>
                  {isCloudSyncing
                    ? 'Syncing your chats and generated images with Cloud Firestore...'
                    : 'Cloud Sync active — your chats, messages, and generated images automatically load whenever you sign in on any device.'}
                </span>
              </div>
              {cloudSyncError && (
                <p className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
                  {cloudSyncError}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleGoogleSignIn}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 cursor-pointer"
              >
                {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GoogleIcon />}
                <span>Switch Google Account</span>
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
                  Sign in to Nexa Arch AI
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sync your chats &amp; generated images across every device
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300">
              <div className="flex items-start gap-2.5">
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span>
                  Your complete chat history, messages, and generated images are automatically
                  saved to your private cloud account.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Switch from phone to laptop anytime — sign in with the same Google account and
                  pick up right where you left off.
                </span>
              </div>
            </div>

            {error && (
              <p className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isSubmitting}
              className="mt-5 inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition-all hover:border-sky-400 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#131c31] dark:text-slate-100 dark:hover:border-sky-500/60 dark:hover:bg-[#18233d] cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4.5 w-4.5 animate-spin text-sky-500" />
                  <span>Connecting to Google...</span>
                </>
              ) : (
                <>
                  <GoogleIcon />
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              You can also continue using Nexa Arch AI as a guest in this browser — sign in with
              Google anytime to save your sessions to the cloud.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
