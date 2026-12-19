/** What a blocked request is answered with. */
export interface BlockedResponse {
  status: number;
  contentType: string;
  body: string;
}

/** What is known about a blocked request when its answer is chosen. */
export interface BlockedRequest {
  path: string;
  /** Lowercase header names. */
  headers: { get(name: string): string | null | undefined };
  /** Rule that decided the block, when there is one. */
  ruleId: string | undefined;
}

/**
 * Chooses the answer to a blocked request; returning `undefined` keeps the
 * default. It runs on the request path, so it must not throw or wait.
 */
export type BlockResponder = (request: BlockedRequest) => BlockedResponse | undefined;

const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>403 Forbidden</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">
<h1>403 Forbidden</h1><p>This request was refused for security reasons.</p>
</body></html>
`;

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
  if (wantsJson(request)) {
    return {
      status: 403,
      contentType: 'application/json; charset=utf-8',
      body: '{"error":"forbidden","code":"PENGESA_BLOCKED"}\n',
    };
  }
  return { status: 403, contentType: 'text/html; charset=utf-8', body: HTML };
}

/**
 * The answer `responder` chose, or the default when there is none, it
 * returns nothing or it throws: a broken responder must not turn a block
 * into a 500 or let the request through.
 */
export function blockedResponse(
  request: BlockedRequest,
  responder: BlockResponder | undefined,
): BlockedResponse {
  try {
    const chosen = responder?.(request);
    if (chosen && typeof chosen.body === 'string') return chosen;
  } catch {
    // Fall through to the default answer.
  }
  return defaultBlockedResponse(request);
}
