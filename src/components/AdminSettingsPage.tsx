import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { NexaLogo } from './NexaLogo';

interface AdminStatus {
  envConfigured: boolean;
  requiresSetup: boolean;
  authenticated: boolean;
}

interface AdminConfig {
  vipCodes: {
    env: string[];
    runtime: string[];
  };
  vipEmails: {
    env: string[];
    runtime: string[];
  };
  showVipRedeemInput: boolean;
  envStatus: {
    geminiConfigured: boolean;
    adminPasswordFromEnv: boolean;
    vipCodesFromEnv: boolean;
    vipEmailsFromEnv: boolean;
    customImageKeyConfigured: boolean;
  };
}

interface AdminSettingsPageProps {
  onReturnToApp: () => void;
  isCurrentSessionVip: boolean;
  onSetLocalVip: (enabled: boolean) => void;
  onPublicConfigChange: (showRedeem: boolean) => void;
}

function maskValue(value: string): string {
  if (value.includes('@')) {
    const [local, domain] = value.split('@');
    const visible = local.slice(0, 2);
    return `${visible}${'•'.repeat(Math.max(3, local.length - 2))}@${domain}`;
  }
  if (value.length <= 4) {
    return '•'.repeat(value.length);
  }
  return `${value.slice(0, 2)}${'•'.repeat(Math.min(8, value.length - 4))}${value.slice(-2)}`;
}

export function AdminSettingsPage({
  onReturnToApp,
  isCurrentSessionVip,
  onSetLocalVip,
  onPublicConfigChange,
}: AdminSettingsPageProps) {
  // Bearer token lives strictly in React memory (never persisted in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [newCode, setNewCode] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [revealedItems, setRevealedItems] = useState<Record<string, boolean>>({});
  const [savingToggle, setSavingToggle] = useState(false);

  const fetchStatus = useCallback(async (token: string | null) => {
    try {
      const resp = await fetch('/api/admin/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Unable to check admin status.');
      const data = (await resp.json()) as AdminStatus;
      setStatus(data);
      return data;
    } catch {
      setAuthError('Unable to connect to server admin service.');
      return null;
    }
  }, []);

  const fetchConfig = useCallback(
    async (token: string) => {
      const resp = await fetch('/api/admin/config', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setConfig(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error('Failed to load admin configuration.');
      }
      const data = (await resp.json()) as AdminConfig;
      setConfig(data);
      onPublicConfigChange(data.showVipRedeemInput);
    },
    [onPublicConfigChange]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      await fetchStatus(null);
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [fetchStatus]);

  const showTempNotice = (msg: string) => {
    setActionError(null);
    setActionNotice(msg);
    window.setTimeout(() => {
      setActionNotice((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 8) {
      setAuthError('Choose a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setIsSubmittingAuth(true);
    try {
      const resp = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Could not claim admin password.');
        await fetchStatus(null);
        return;
      }
      setAdminToken(data.token);
      setPassword('');
      setConfirmPassword('');
      await fetchStatus(data.token);
      await fetchConfig(data.token);
    } catch {
      setAuthError('Network error while setting admin password.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!password) {
      setAuthError('Please enter your admin password.');
      return;
    }
    setIsSubmittingAuth(true);
    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Invalid admin password.');
        return;
      }
      setAdminToken(data.token);
      setPassword('');
      await fetchStatus(data.token);
      await fetchConfig(data.token);
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    setAdminToken(null);
    setConfig(null);
    setRevealedItems({});
    await fetchStatus(null);
  };

  const handleAddCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setActionError(null);
    const trimmed = newCode.trim();
    if (!trimmed) return;
    try {
      const resp = await fetch('/api/admin/vip-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = (await resp.json()) as { runtime?: string[]; error?: string };
      if (!resp.ok) {
        setActionError(data.error || 'Could not add VIP code.');
        return;
      }
      setNewCode('');
      setConfig((prev) =>
        prev && data.runtime
          ? { ...prev, vipCodes: { ...prev.vipCodes, runtime: data.runtime } }
          : prev
      );
      showTempNotice('VIP code added to server memory.');
    } catch {
      setActionError('Failed to save VIP code.');
    }
  };

  const handleDeleteCode = async (code: string) => {
    if (!adminToken) return;
    setActionError(null);
    try {
      const resp = await fetch('/api/admin/vip-codes', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ code }),
      });
      const data = (await resp.json()) as { runtime?: string[] };
      if (resp.ok && data.runtime) {
        setConfig((prev) =>
          prev ? { ...prev, vipCodes: { ...prev.vipCodes, runtime: data.runtime! } } : prev
        );
        showTempNotice('VIP code removed.');
      }
    } catch {
      setActionError('Failed to remove VIP code.');
    }
  };

  const handleAddEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setActionError(null);
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed) return;
    try {
      const resp = await fetch('/api/admin/vip-emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await resp.json()) as { runtime?: string[]; error?: string };
      if (!resp.ok) {
        setActionError(data.error || 'Could not add authorized email.');
        return;
      }
      setNewEmail('');
      setConfig((prev) =>
        prev && data.runtime
          ? { ...prev, vipEmails: { ...prev.vipEmails, runtime: data.runtime } }
          : prev
      );
      showTempNotice('Authorized email added.');
    } catch {
      setActionError('Failed to save authorized email.');
    }
  };

  const handleDeleteEmail = async (email: string) => {
    if (!adminToken) return;
    setActionError(null);
    try {
      const resp = await fetch('/api/admin/vip-emails', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ email }),
      });
      const data = (await resp.json()) as { runtime?: string[] };
      if (resp.ok && data.runtime) {
        setConfig((prev) =>
          prev ? { ...prev, vipEmails: { ...prev.vipEmails, runtime: data.runtime! } } : prev
        );
        showTempNotice('Authorized email removed.');
      }
    } catch {
      setActionError('Failed to remove email.');
    }
  };

  const handleToggleRedeemInput = async () => {
    if (!adminToken || !config || savingToggle) return;
    setSavingToggle(true);
    setActionError(null);
    const nextValue = !config.showVipRedeemInput;
    try {
      const resp = await fetch('/api/admin/preferences', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ showVipRedeemInput: nextValue }),
      });
      if (!resp.ok) throw new Error();
      setConfig((prev) => (prev ? { ...prev, showVipRedeemInput: nextValue } : prev));
      onPublicConfigChange(nextValue);
      showTempNotice(
        nextValue
          ? 'Code redemption input enabled inside Upgrade modal.'
          : 'Code redemption input hidden from public Upgrade modal.'
      );
    } catch {
      setActionError('Could not update visibility preference.');
    } finally {
      setSavingToggle(false);
    }
  };

  const toggleReveal = (key: string) => {
    setRevealedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const envRows = config
    ? [
        {
          label: 'AI Service Key',
          envVar: 'GEMINI_API_KEY',
          configured: config.envStatus.geminiConfigured,
          detail: 'Server-managed secret',
        },
        {
          label: 'Admin Password',
          envVar: 'ADMIN_PASSWORD',
          configured: config.envStatus.adminPasswordFromEnv,
          detail: config.envStatus.adminPasswordFromEnv
            ? 'Loaded from environment'
            : 'Using claimed runtime password',
        },
        {
          label: 'VIP Access Codes',
          envVar: 'VIP_ACCESS_CODES',
          configured: config.envStatus.vipCodesFromEnv,
          detail: `${config.vipCodes.env.length} from env · ${config.vipCodes.runtime.length} runtime`,
        },
        {
          label: 'VIP Emails',
          envVar: 'VIP_AUTHORIZED_EMAILS',
          configured: config.envStatus.vipEmailsFromEnv,
          detail: `${config.vipEmails.env.length} from env · ${config.vipEmails.runtime.length} runtime`,
        },
        {
          label: 'Image Renderer Key',
          envVar: 'AI_HORDE_API_KEY',
          configured: config.envStatus.customImageKeyConfigured,
          detail: config.envStatus.customImageKeyConfigured
            ? 'Custom server key active'
            : 'Using server anonymous tier',
        },
      ]
    : [];

  return (
    <div className="nexa-cyber-grid relative flex min-h-screen w-full flex-col overflow-y-auto text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#060913]/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <NexaLogo size="sm" />
            <span className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
              Admin Settings
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onReturnToApp}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Chat</span>
            </button>
            {adminToken && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-rose-400 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-rose-500/50 dark:hover:text-rose-200 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Lock</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-[#090E1C]">
            <div className="h-6 w-44 rounded bg-slate-200 dark:bg-slate-800/80 animate-pulse" />
            <div className="h-4 w-full rounded bg-slate-200/80 dark:bg-slate-800/60 animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-slate-200/90 dark:bg-slate-800/70 animate-pulse" />
          </div>
        ) : !adminToken || !config ? (
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm dark:border-slate-800 dark:bg-[#090E1C] dark:shadow-none">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-300">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50">
                  {status?.requiresSetup ? 'Claim Admin Password' : 'Owner Sign In'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {status?.requiresSetup
                    ? 'First-run setup for private VIP and configuration controls.'
                    : 'Enter your server admin password to manage private access.'}
                </p>
              </div>
            </div>

            <form
              onSubmit={status?.requiresSetup ? handleSetupSubmit : handleLoginSubmit}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {status?.requiresSetup ? 'Create Admin Password' : 'Admin Password'}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={status?.requiresSetup ? 'new-password' : 'current-password'}
                    placeholder={status?.requiresSetup ? 'At least 8 characters' : 'Enter password'}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#060913] dark:text-slate-100 dark:placeholder-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {status?.requiresSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#060913] dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>
              )}

              {authError && (
                <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="w-full rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingAuth
                  ? 'Verifying...'
                  : status?.requiresSetup
                  ? 'Set Password & Open'
                  : 'Unlock Settings'}
              </button>
            </form>

            {status?.requiresSetup && (
              <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                For a permanent password across server restarts, set{' '}
                <code className="font-mono text-slate-800 dark:text-slate-200">ADMIN_PASSWORD</code> in{' '}
                Settings → Secrets before sharing your app.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-5 dark:border-slate-800/80">
              <div>
                <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  Private Access & Environment Controls
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Secrets remain strictly on the server. Values added below apply immediately for this running server instance.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 shrink-0">
                <ShieldCheck className="h-4 w-4" />
                <span>Authenticated session</span>
              </div>
            </div>

            {actionNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                <Check className="h-4 w-4 shrink-0" />
                <span>{actionNotice}</span>
              </div>
            )}

            {actionError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {actionError}
              </div>
            )}

            {/* Quick Local VIP & Visibility Controls */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#090E1C]">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Public Upgrade Modal Input
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Keep the access-code field hidden from public visitors, or temporarily enable it when sharing a family code.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800/80">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {config.showVipRedeemInput ? 'Visible in modal' : 'Hidden from public'}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleRedeemInput}
                    disabled={savingToggle}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      config.showVipRedeemInput
                        ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-400/60 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25'
                        : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-500/50'
                    }`}
                  >
                    {config.showVipRedeemInput ? 'Hide Input' : 'Show Input'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#090E1C]">
                <div>
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      This Browser Session
                    </h2>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Activate or revoke VIP Lifetime access directly on this device without exposing any code in the UI.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800/80">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isCurrentSessionVip ? 'VIP Lifetime Active' : 'Standard Plan'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSetLocalVip(!isCurrentSessionVip);
                      showTempNotice(
                        !isCurrentSessionVip
                          ? 'VIP Lifetime activated for this browser.'
                          : 'VIP status cleared for this browser.'
                      );
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isCurrentSessionVip
                        ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/45 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
                    }`}
                  >
                    {isCurrentSessionVip ? 'Revoke VIP' : 'Grant VIP Here'}
                  </button>
                </div>
              </div>
            </section>

            {/* VIP Access Codes & Authorized Emails */}
            <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* VIP Codes */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#090E1C]">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    VIP Access Codes
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  For persistence across restarts, add comma-separated codes to{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-300">VIP_ACCESS_CODES</code>.
                </p>

                <form onSubmit={handleAddCode} className="mt-4 flex gap-2">
                  <input
                    type="password"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="Add new access code..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-sky-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#060913] dark:text-slate-100 dark:placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/45 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800/80 dark:border-slate-800/80">
                  {config.vipCodes.env.length === 0 && config.vipCodes.runtime.length === 0 ? (
                    <p className="py-4 text-xs text-slate-500">
                      No VIP codes configured yet. Add one above or set{' '}
                      <code className="font-mono text-slate-600 dark:text-slate-400">
                        VIP_ACCESS_CODES
                      </code>{' '}
                      in Secrets.
                    </p>
                  ) : (
                    <>
                      {config.vipCodes.env.map((code, idx) => {
                        const key = `env-code-${idx}`;
                        const isRevealed = Boolean(revealedItems[key]);
                        return (
                          <div key={key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="font-mono text-slate-800 dark:text-slate-200">
                                {isRevealed ? code : maskValue(code)}
                              </span>
                              <span className="ml-2 text-slate-500">· env</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleReveal(key)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              aria-label={isRevealed ? 'Mask code' : 'Reveal code'}
                            >
                              {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        );
                      })}
                      {config.vipCodes.runtime.map((code, idx) => {
                        const key = `rt-code-${idx}`;
                        const isRevealed = Boolean(revealedItems[key]);
                        return (
                          <div key={key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="font-mono text-slate-800 dark:text-slate-200">
                                {isRevealed ? code : maskValue(code)}
                              </span>
                              <span className="ml-2 text-slate-500">· runtime</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleReveal(key)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                aria-label={isRevealed ? 'Mask code' : 'Reveal code'}
                              >
                                {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCode(code)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-300 cursor-pointer"
                                aria-label="Remove code"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>

              {/* Authorized VIP Emails */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#090E1C]">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Authorized VIP Emails
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Auto-unlocks VIP on sign-in. Set{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-300">
                    VIP_AUTHORIZED_EMAILS
                  </code>{' '}
                  for persistence.
                </p>

                <form onSubmit={handleAddEmail} className="mt-4 flex gap-2">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="family@example.com"
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-purple-500/70 focus:bg-white dark:border-slate-800 dark:bg-[#060913] dark:text-slate-100 dark:placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl border border-purple-300 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-100 dark:border-purple-500/45 dark:bg-purple-500/15 dark:text-purple-200 dark:hover:bg-purple-500/25 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800/80 dark:border-slate-800/80">
                  {config.vipEmails.env.length === 0 && config.vipEmails.runtime.length === 0 ? (
                    <p className="py-4 text-xs text-slate-500">
                      No authorized VIP emails configured yet.
                    </p>
                  ) : (
                    <>
                      {config.vipEmails.env.map((email, idx) => {
                        const key = `env-email-${idx}`;
                        const isRevealed = Boolean(revealedItems[key]);
                        return (
                          <div key={key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0 truncate">
                              <span className="font-mono text-slate-800 dark:text-slate-200">
                                {isRevealed ? email : maskValue(email)}
                              </span>
                              <span className="ml-2 text-slate-500">· env</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleReveal(key)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              aria-label={isRevealed ? 'Mask email' : 'Reveal email'}
                            >
                              {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        );
                      })}
                      {config.vipEmails.runtime.map((email, idx) => {
                        const key = `rt-email-${idx}`;
                        const isRevealed = Boolean(revealedItems[key]);
                        return (
                          <div key={key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0 truncate">
                              <span className="font-mono text-slate-800 dark:text-slate-200">
                                {isRevealed ? email : maskValue(email)}
                              </span>
                              <span className="ml-2 text-slate-500">· runtime</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleReveal(key)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                aria-label={isRevealed ? 'Mask email' : 'Reveal email'}
                              >
                                {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEmail(email)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-300 cursor-pointer"
                                aria-label="Remove email"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Server Environment Variable Status (Read-Only, No Keys Displayed) */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#090E1C]">
              <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Server Environment Status
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Read-only status check. Manage permanent secrets in Settings → Secrets.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800/80 dark:bg-slate-900/50 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Setting</th>
                      <th className="px-5 py-3 font-medium">Variable</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                    {envRows.map((row) => (
                      <tr key={row.envVar} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-200 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.envVar}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <span
                            className={
                              row.configured
                                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }
                          >
                            {row.configured ? 'Configured' : 'Not set'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
