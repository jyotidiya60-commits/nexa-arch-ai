const HTML_PATTERN =
  /^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b|<\?xml\b|<title\b)/i;

const HTML_FRAGMENT_PATTERN =
  /<\/html>|<\/body>|<title>\s*(?:4\d\d|5\d\d|error|bad gateway|service unavailable|not found|forbidden)/i;

export function isRawHtmlPayload(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  return HTML_PATTERN.test(trimmed) || HTML_FRAGMENT_PATTERN.test(trimmed);
}

export function isHtmlResponse(resp: Response): boolean {
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html') || ct.includes('application/xhtml');
}

export function isGatewayStatus(status: number): boolean {
  return status === 502 || status === 504;
}

export function isTransientRestartStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/**
 * Extracts a concise, readable plain-text summary (plus exact HTTP status) from an HTML error page
 * so we show the real status & error message instead of dumping raw HTML/CSS markup.
 */
export function extractReadableHtmlError(
  html: string,
  status?: number,
  statusText?: string
): string {
  const statusPrefix =
    typeof status === 'number' && status > 0
      ? `HTTP ${status}${statusText ? ` ${statusText}` : ''}`
      : 'HTTP Error';

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const cleanTagText = (raw?: string) =>
    (raw || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();

  const title = cleanTagText(titleMatch?.[1]);
  const h1 = cleanTagText(h1Match?.[1]);

  if (title && h1 && !h1.toLowerCase().includes(title.toLowerCase())) {
    return `${statusPrefix}: ${title} — ${h1.slice(0, 180)} (server returned HTML instead of API response)`;
  }
  const primary = h1 || title;
  if (primary) {
    const proxyHint =
      status === 403
        ? ' — Blocked by preview proxy before reaching the app server (allow third-party cookies for aistudio.google.com / *.run.app, disable Edge Tracking Prevention for this site, or open in a new tab / Chrome).'
        : '';
    return `${statusPrefix}: ${primary.slice(0, 220)} (server returned HTML instead of API response)${proxyHint}`;
  }

  const stripped = cleanTagText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  );
  if (stripped) {
    return `${statusPrefix}: ${stripped.slice(0, 220)} (server returned HTML instead of API response)`;
  }
  return `${statusPrefix}: Server returned an HTML response instead of JSON/stream data.`;
}

/**
 * Preserves the exact underlying API error message and status code.
 * Only converts raw HTML markup into a concise readable status + title summary.
 */
export function sanitizeErrorMessage(
  err: unknown,
  fallback = 'Unknown API error occurred.'
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (isRawHtmlPayload(trimmed) || (/<[a-z][\s\S]*>/i.test(trimmed) && trimmed.includes('</'))) {
    return extractReadableHtmlError(trimmed);
  }

  return trimmed;
}

export type SafeJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; isHtml: boolean; status: number; error: string };

export async function safeReadJson<T>(resp: Response): Promise<SafeJsonResult<T>> {
  const statusLabel = `HTTP ${resp.status}${resp.statusText ? ` ${resp.statusText}` : ''}`;
  let text = '';
  try {
    text = await resp.text();
  } catch (readErr) {
    const detail = readErr instanceof Error ? readErr.message : 'failed to read response body';
    return {
      ok: false,
      isHtml: false,
      status: resp.status,
      error: `${statusLabel}: ${detail}`,
    };
  }

  if (isHtmlResponse(resp) || isRawHtmlPayload(text)) {
    return {
      ok: false,
      isHtml: true,
      status: resp.status,
      error: extractReadableHtmlError(text, resp.status, resp.statusText),
    };
  }

  if (!text.trim()) {
    return {
      ok: false,
      isHtml: false,
      status: resp.status,
      error: `${statusLabel}: Empty response body from server.`,
    };
  }

  try {
    const parsed = JSON.parse(text) as T;
    return { ok: true, data: parsed };
  } catch {
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 260);
    return {
      ok: false,
      isHtml: false,
      status: resp.status,
      error: `${statusLabel}: ${snippet}`,
    };
  }
}

export async function formatResponseError(resp: Response): Promise<{
  message: string;
  data?: { error?: string; limitType?: 'text' | 'image'; resetAt?: number; status?: number };
}> {
  const statusLabel = `HTTP ${resp.status}${resp.statusText ? ` ${resp.statusText}` : ''}`;
  const parsed = await safeReadJson<{
    error?: string;
    message?: string;
    limitType?: 'text' | 'image';
    resetAt?: number;
    status?: number;
  }>(resp);

  if (parsed.ok) {
    const rawDetail = (parsed.data.error || parsed.data.message || '').trim();
    if (rawDetail) {
      const hasStatus = /\b(?:HTTP\s*)?[45]\d\d\b/i.test(rawDetail);
      return {
        message: hasStatus ? rawDetail : `${statusLabel}: ${rawDetail}`,
        data: parsed.data,
      };
    }
    return {
      message: `${statusLabel}: ${JSON.stringify(parsed.data).slice(0, 260)}`,
      data: parsed.data,
    };
  }

  return { message: parsed.error };
}

/**
 * Strips inline {{food:kind|query|caption}} tokens (and any half-streamed tail)
 * so Copy & Share produce clean plain Markdown recipes.
 */
export function stripFoodTokens(text: string): string {
  if (!text) return '';
  return text
    .replace(/\{\{food:[^}]*\}\}/gi, '')
    .replace(/\{\{food:[^}]*$/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
