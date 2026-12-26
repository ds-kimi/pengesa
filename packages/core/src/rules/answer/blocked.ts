import { notTold } from '../../told.ts';
import { isUnawaited } from '../../unawaited.ts';
import { web } from '../../web.ts';
import { type RateLimitRetry, rateLimitHeaders } from './limited.ts';
import { isUsable } from './usable.ts';

/** What a blocked request is answered with. */
export interface BlockedResponse {
  status: number;
  contentType: string;
  body: string;
  /** Extra response headers, lowercase names (`retry-after` on a rate limit). */
  headers?: Record<string, string> | undefined;
}

/** What is known about a blocked request when its answer is chosen. */
export interface BlockedRequest {
  path: string;
  /** Lowercase header names. */
  headers: { get(name: string): string | null | undefined };
  /** Rule that decided the block, when there is one. */
  ruleId: string | undefined;
  /** Set when a rate limit refused the request. */
  retry?: RateLimitRetry | undefined;
  /** Status pengesa would answer with: 429 for a rate limit, else 403. Set for `blockResponse`. */
  status?: number | undefined;
  /** Headers pengesa would add, as `BlockedResponse.headers`. Set for `blockResponse`. */
  responseHeaders?: Record<string, string> | undefined;
}

/**
 * Chooses the answer to a blocked request; returning `undefined` keeps the
 * default. It runs on the request path, so it must not throw or wait.
 */
export type BlockResponder = (request: BlockedRequest) => BlockedResponse | undefined;

function page(title: string, text: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"></head>
<body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">
<h1>${title}</h1><p>${text}</p>
</body></html>
`;
}

const FORBIDDEN = page(
  '403 Forbidden',
  'This request was refused for security reasons. If you think that is a mistake, contact the site owner.',
);
const LIMITED = page(
  '429 Too Many Requests',
  'Too many requests in a short time. Wait a little, then try again.',
);

/**
 * True when the client is a program rather than a browser page. A server
 * action posted by Next's client runtime carries `next-action` and expects
 * no HTML; a browser navigation always lists `text/html` first.
 */
function wantsJson(request: BlockedRequest): boolean {
  const accept = request.headers.get('accept') ?? '';
  if (accept.includes('text/html')) return false;
  if (accept.includes('json') || request.headers.get('next-action')) return true;
  return request.path === '/api' || request.path.startsWith('/api/');
}

/**
 * The default answer: JSON for API clients, a short HTML page for browsers.
 * The rule id is left out of both, so a scanner cannot learn which rule to
 * work around; it is in the event.
 */
export function defaultBlockedResponse(request: BlockedRequest): BlockedResponse {
  const limited = request.retry !== undefined;
  const status = limited ? 429 : 403;
  const headers = request.retry ? rateLimitHeaders(request.retry) : undefined;
  if (wantsJson(request)) {
    const error = limited ? 'too many requests' : 'forbidden';
    const body = `{"error":"${error}","code":"PENGESA_BLOCKED"}\n`;
    return { status, contentType: 'application/json; charset=utf-8', body, headers };
  }
  const body = limited ? LIMITED : FORBIDDEN;
  return { status, contentType: 'text/html; charset=utf-8', body, headers };
}

/** Says once that an answer of the application was not used. `problem` is never a text of a client. */
function tellUnused(problem: string): void {
  try {
    const text = `blockResponse ${problem}: blocked requests get the default answer. This is said once.`;
    for (const news of notTold([text])) web.console.error(`[pengesa] ${news}`);
  } catch {
    // The block matters more than the message.
  }
}

/**
 * The answer `responder` chose, or the default when there is none, it returns
 * nothing, it throws or no server could send it: a broken responder must not
 * turn a block into a 500 or let the request through.
 */
export function blockedResponse(
  request: BlockedRequest,
  responder: BlockResponder | undefined,
): BlockedResponse {
  const fallback = defaultBlockedResponse(request);
  if (!responder) return fallback;
  try {
    const chosen = responder({
      ...request,
      status: fallback.status,
      responseHeaders: { ...fallback.headers },
    });
    if (isUsable(chosen)) return chosen;
    if (isUnawaited(chosen)) tellUnused('gave a promise, and nothing waits for it');
    else if (chosen) tellUnused('gave an answer that no server can send');
  } catch {
    tellUnused('threw an error');
  }
  return fallback;
}
