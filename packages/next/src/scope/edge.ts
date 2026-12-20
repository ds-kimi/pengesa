import { blockedFetchResponse } from '@pengesa/fetch';
import { actionHeaders, NO_HEADERS } from './headers.ts';
import type { GuardSession, HeaderReader, Scope } from './types.ts';

// The Edge runtime has no installed runtime to read a configuration or the
// client address from: guards check schema and `auth`, and origin and rate
// limit findings are not acted on. `withPengesa` in the proxy is where the
// request layer runs on Edge.
function edgeSession(headers: HeaderReader): GuardSession {
  return { headers, ip: undefined, report: () => false };
}

/** Guards on the Edge runtime. */
export const edgeScope: Scope = {
  route: (request, fn) => fn(edgeSession(request.headers)),
  action: async (_args, fn) => fn(edgeSession((await actionHeaders()) ?? NO_HEADERS)),
  blocked: (request, ruleId, retry) => blockedFetchResponse(request, ruleId, undefined, retry),
};
