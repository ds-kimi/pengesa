import { type BlockResponder, blockedResponse, type RateLimitRetry } from '@pengesa/core';

/** `Response` throws when one of these comes with a body, an empty one too. */
const WITHOUT_BODY = [204, 205, 304];

/** The answer to a blocked Fetch request, as a `Response`. */
export function blockedFetchResponse(
  request: Request,
  ruleId: string | undefined,
  responder: BlockResponder | undefined,
  retry?: RateLimitRetry,
): Response {
  const path = new URL(request.url, 'http://localhost').pathname;
  const answer = blockedResponse({ path, headers: request.headers, ruleId, retry }, responder);
  const headers = new Headers({ 'content-type': answer.contentType, 'cache-control': 'no-store' });
  // One by one, as on Node: in an object, `Cache-Control` would be added to
  // `cache-control` instead of taking its place.
  for (const [name, value] of Object.entries(answer.headers ?? {})) headers.set(name, value);
  const body = WITHOUT_BODY.includes(answer.status) ? null : answer.body;
  return new Response(body, { status: answer.status, headers });
}
