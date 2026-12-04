import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { NexaLogo } from './NexaLogo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  onAuthenticate: (payload: { name: string; email: string; specialty: string }) => void;
}

const SPECIALTY_OPTIONS = [
  'Architecture & Urban Design',
  'Interior Design',
  'Exterior & Facade Design',
  'Real Estate & Homeowner',
  'Software & General AI',
];

export function AuthModal({ isOpen, onClose, onBackToHome, onAuthenticate }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState(SPECIALTY_OPTIONS[0]);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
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

    const derivedName =
      mode === 'signup'
        ? trimmedName
        : trimmedEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

    onAuthenticate({
      name: derivedName,
      email: trimmedEmail,
      specialty: mode === 'signup' ? specialty : 'Nexa Arch Member',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-[#090E1C] p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <NexaLogo size="md" />
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-semibold text-slate-50">
              {mode === 'signin' ? 'Sign in to Nexa Arch AI' : 'Create your studio account'}
            </h2>
            <p className="text-xs text-slate-400">
              Save your design profile and workspace preferences
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'signin'
                ? 'bg-slate-800 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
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
                ? 'bg-slate-800 text-sky-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                Full Name
              </label>
              <div className="relative mt-1.5">
                <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full rounded-xl border border-slate-800 bg-slate-900/80 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500/70"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
              Email Address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="architect@studio.com"
                className="w-full rounded-xl border border-slate-800 bg-slate-900/80 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500/70"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-slate-800 bg-slate-900/80 py-2.5 pl-9 pr-10 text-sm text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500/70"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-specialty" className="block text-xs font-medium text-slate-300">
                Primary Focus
              </label>
              <select
                id="auth-specialty"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors focus:border-sky-500/70"
              >
                {SPECIALTY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} className="bg-slate-900 text-slate-100">
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="mt-2 w-full rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_0_22px_rgba(56,189,248,0.25)] transition-all hover:from-sky-400 hover:to-purple-500 cursor-pointer"
          >
            {mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
