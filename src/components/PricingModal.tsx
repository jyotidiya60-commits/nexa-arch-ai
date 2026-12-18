import { useState, type FormEvent } from 'react';
import { ArrowLeft, Award, Check, KeyRound, Layers, Sparkles, X, Zap } from 'lucide-react';
import { PRICING_TIERS, type PlanTierId } from '../types/chat';

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToHome: () => void;
  currentPlan: PlanTierId;
  isVip: boolean;
  showVipRedeemInput: boolean;
  onSelectPlan: (plan: PlanTierId) => void;
  onUnlockVip: (codeOrEmail: string) => Promise<{ unlocked: boolean; error?: string }>;
}

export function PricingModal({
  isOpen,
  onClose,
  onBackToHome,
  currentPlan,
  isVip,
  showVipRedeemInput,
  onSelectPlan,
  onUnlockVip,
}: PricingModalProps) {
  const [confirmationNote, setConfirmationNote] = useState<string | null>(null);
  const [vipInput, setVipInput] = useState('');
  const [vipError, setVipError] = useState<string | null>(null);
  const [isCheckingVip, setIsCheckingVip] = useState(false);

  if (!isOpen) return null;

  const handleChoose = (tierId: PlanTierId, tierName: string) => {
    onSelectPlan(tierId);
    setVipError(null);
    setConfirmationNote(`${tierName} is now active for your Nexa Arch AI workspace.`);
  };

  const handleVipSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isCheckingVip) return;
    setVipError(null);
    const trimmed = vipInput.trim();
    if (!trimmed) {
      setVipError('Please enter your access code.');
      return;
    }
    setIsCheckingVip(true);
    try {
      const result = await onUnlockVip(trimmed);
      if (result.unlocked) {
        setVipInput('');
        setConfirmationNote(
          'Advanced Plan (VIP Lifetime Free) unlocked! Full access to architectural renders, priority speed, and unlimited chats is now active.'
        );
      } else {
        setVipError(result.error || 'Invalid access code. Please check and try again.');
      }
    } finally {
      setIsCheckingVip(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
    >
      <div className="relative my-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-[0_24px_60px_rgba(15,23,42,0.18)] dark:border-slate-800 dark:bg-[#090E1C] dark:shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800/80">
          <div>
            <button
              type="button"
              onClick={onBackToHome}
              className="mb-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-500/50 hover:text-sky-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
            <h2
              id="pricing-modal-title"
              className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
            >
              Nexa Arch AI Studio Plans
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Transparent monthly INR pricing for solo creators, interior designers, and architectural studios.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-100 cursor-pointer"
            aria-label="Close pricing modal"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {(isVip || confirmationNote) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-500/40 dark:bg-[#0e1f1c] dark:text-emerald-100">
            <div className="flex items-center gap-2.5">
              {isVip ? (
                <Award className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Check className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
              )}
              <span>
                {confirmationNote ||
                  'Advanced Plan (VIP Lifetime Free) is active — unlimited architectural renders, priority speed & full suite unlocked.'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-300 dark:hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Return to workspace
            </button>
          </div>
        )}

        {/* 3 Tier Grid */}
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3 items-stretch">
          {PRICING_TIERS.map((tier) => {
            const isCurrent = isVip ? tier.id === 'advanced' : currentPlan === tier.id;
            const isPro = Boolean(tier.highlighted);
            const isVipAdvanced = isVip && tier.id === 'advanced';

            return (
              <div
                key={tier.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  isVipAdvanced
                    ? 'border-emerald-400 bg-emerald-50/60 dark:border-emerald-500/50 dark:bg-[#0d1c1d]'
                    : isPro
                    ? 'border-sky-400 bg-sky-50/55 dark:border-sky-500/50 dark:bg-[#0f172a]'
                    : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/55'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {tier.name}
                    </h3>
                    {tier.id === 'pro' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-300 whitespace-nowrap">
                        <Zap className="h-3.5 w-3.5" />
                        <span>Popular</span>
                      </span>
                    )}
                    {tier.id === 'advanced' && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${
                          isVipAdvanced
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>{isVipAdvanced ? 'VIP Lifetime Free' : 'Studio'}</span>
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tier.audience}</p>

                  <div className="mt-5 flex items-baseline gap-1 font-display tabular-nums">
                    <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {isVipAdvanced ? 'Rs 0' : tier.priceInr}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {isVipAdvanced ? '/lifetime' : tier.cadence}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm font-medium leading-snug text-slate-700 dark:text-slate-200">
                    {tier.summary}
                  </p>

                  <div className="my-4 h-px bg-slate-200 dark:bg-slate-800/90" />

                  <ul className="space-y-2.5">
                    {tier.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                      >
                        <Check
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            isVipAdvanced
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isPro
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-purple-600 dark:text-purple-400'
                          }`}
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleChoose(tier.id, tier.name)}
                  disabled={isCurrent}
                  className={`mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    isCurrent
                      ? isVipAdvanced
                        ? 'border border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/45 dark:bg-emerald-500/15 dark:text-emerald-200 cursor-default'
                        : 'border border-slate-200 bg-slate-200/70 text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400 cursor-default'
                      : isPro
                      ? 'bg-gradient-to-r from-sky-500 to-purple-600 text-white shadow-[0_8px_20px_rgba(56,189,248,0.22)] hover:from-sky-400 hover:to-purple-500'
                      : 'border border-slate-300 bg-white text-slate-800 hover:border-sky-500/60 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isCurrent ? (
                    <span>{isVipAdvanced ? 'VIP Lifetime Free Active' : 'Current Plan'}</span>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>Select {tier.name}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Optional admin-enabled access code redemption (hidden by default from public UI) */}
        {showVipRedeemInput && !isVip && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800/90 dark:bg-slate-900/55">
            <form
              onSubmit={handleVipSubmit}
              className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
            >
              <div className="flex-1">
                <label
                  htmlFor="vip-access-input"
                  className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <KeyRound className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span>Redeem Access Code</span>
                </label>
                <input
                  id="vip-access-input"
                  type="password"
                  autoComplete="off"
                  value={vipInput}
                  onChange={(e) => {
                    setVipInput(e.target.value);
                    if (vipError) setVipError(null);
                  }}
                  placeholder="Enter private access code..."
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-purple-500/65 dark:border-slate-800 dark:bg-[#070B16] dark:text-slate-100 dark:placeholder-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={isCheckingVip}
                className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl border border-purple-300 bg-purple-100 px-5 text-sm font-semibold text-purple-800 transition-all hover:bg-purple-200/70 dark:border-purple-500/45 dark:bg-[#231938] dark:text-purple-100 dark:hover:border-purple-400/70 dark:hover:bg-[#2d2047] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{isCheckingVip ? 'Verifying...' : 'Unlock'}</span>
              </button>
            </form>
            {vipError && (
              <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-300">{vipError}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
