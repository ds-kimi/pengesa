import { type BlockResponder, blockedResponse, type RateLimitRetry } from '@pengesa/core';

/** The answer to a blocked Fetch request, as a `Response`. */
export function blockedFetchResponse(
  request: Request,
  ruleId: string | undefined,
  responder: BlockResponder | undefined,
  retry?: RateLimitRetry,
): Response {
  const path = new URL(request.url, 'http://localhost').pathname;
  const answer = blockedResponse({ path, headers: request.headers, ruleId, retry }, responder);
  return new Response(answer.body, {
    status: answer.status,
    headers: {
      ...answer.headers,
      'content-type': answer.contentType,
      'cache-control': 'no-store',
    },
  });
}
