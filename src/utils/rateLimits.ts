import type { ChatSession, UserProfile } from '../types/chat';

export const USAGE_LOG_STORAGE_KEY = 'nexa_arch_usage_log_v1';
export const ROLLING_WINDOW_MS = 12 * 60 * 60 * 1000; // 12 hours
export const FREE_TEXT_LIMIT = 40;
export const FREE_IMAGE_LIMIT = 5;

export interface UsageLog {
  textTimestamps: number[];
  imageTimestamps: number[];
}

export interface QuotaBucketStatus {
  used: number;
  limit: number | null;
  remaining: number | null;
  isExceeded: boolean;
  resetAt: number | null;
}

export interface UsageQuotaSnapshot {
  isUnlimited: boolean;
  windowHours: number;
  text: QuotaBucketStatus;
  image: QuotaBucketStatus;
}

export function isUnlimitedUser(user: UserProfile): boolean {
  return Boolean(user.isVip) || user.planTier === 'pro' || user.planTier === 'advanced';
}

export function pruneTimestamps(timestamps: number[], now = Date.now()): number[] {
  const cutoff = now - ROLLING_WINDOW_MS;
  return timestamps
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= now + 60_000)
    .sort((a, b) => a - b);
}

export function pruneUsageLog(log: UsageLog, now = Date.now()): UsageLog {
  return {
    textTimestamps: pruneTimestamps(log.textTimestamps, now),
    imageTimestamps: pruneTimestamps(log.imageTimestamps, now),
  };
}

export function loadOrSeedUsageLog(sessions: ChatSession[], now = Date.now()): UsageLog {
  try {
    const saved = localStorage.getItem(USAGE_LOG_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<UsageLog>;
      if (Array.isArray(parsed.textTimestamps) && Array.isArray(parsed.imageTimestamps)) {
        return pruneUsageLog(
          {
            textTimestamps: parsed.textTimestamps,
            imageTimestamps: parsed.imageTimestamps,
          },
          now
        );
      }
    }
  } catch {
    // Ignore storage read failure
  }

  // First-time migration: seed from existing saved session timestamps inside the last 12 hours
  const textTimestamps: number[] = [];
  const imageTimestamps: number[] = [];
  const cutoff = now - ROLLING_WINDOW_MS;

  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.createdAt <= cutoff) continue;
      if (msg.role === 'user') {
        if (msg.content.trim().length > 0) {
          textTimestamps.push(msg.createdAt);
        }
        if (msg.images && msg.images.length > 0) {
          for (let i = 0; i < msg.images.length; i += 1) {
            imageTimestamps.push(msg.createdAt);
          }
        }
      } else if (msg.role === 'assistant' && msg.generatedImages && msg.generatedImages.length > 0) {
        for (let i = 0; i < msg.generatedImages.length; i += 1) {
          imageTimestamps.push(msg.createdAt);
        }
      }
    }
  }

  return pruneUsageLog({ textTimestamps, imageTimestamps }, now);
}

export function saveUsageLog(log: UsageLog): void {
  try {
    localStorage.setItem(USAGE_LOG_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Ignore quota error
  }
}

export function computeBucketStatus(
  timestamps: number[],
  limit: number | null,
  now = Date.now()
): QuotaBucketStatus {
  const active = pruneTimestamps(timestamps, now);
  const used = active.length;

  if (limit === null) {
    return {
      used,
      limit: null,
      remaining: null,
      isExceeded: false,
      resetAt: null,
    };
  }

  const remaining = Math.max(0, limit - used);
  const isExceeded = used >= limit;
  const resetAt =
    isExceeded && active.length >= limit
      ? active[active.length - limit] + ROLLING_WINDOW_MS
      : active.length > 0
      ? active[0] + ROLLING_WINDOW_MS
      : null;

  return {
    used,
    limit,
    remaining,
    isExceeded,
    resetAt,
  };
}

export function computeUsageQuota(
  log: UsageLog,
  user: UserProfile,
  now = Date.now()
): UsageQuotaSnapshot {
  const unlimited = isUnlimitedUser(user);
  return {
    isUnlimited: unlimited,
    windowHours: 12,
    text: computeBucketStatus(log.textTimestamps, unlimited ? null : FREE_TEXT_LIMIT, now),
    image: computeBucketStatus(log.imageTimestamps, unlimited ? null : FREE_IMAGE_LIMIT, now),
  };
}

export function formatCountdown(targetTs: number | null, now = Date.now()): string {
  if (!targetTs) return '00m 00s';
  const remainingMs = Math.max(0, targetTs - now);
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${pad(minutes)}m ${pad(seconds)}s`;
}
