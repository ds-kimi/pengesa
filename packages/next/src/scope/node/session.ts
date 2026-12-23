import { clientIp } from '@pengesa/core';
import { type RequestContext, setUser } from '@pengesa/node';
import { type Runtime, reportSinkMatch, requestOf } from '@pengesa/node/internal';
import type { GuardSession, HeaderReader } from '../types.ts';

export function sessionOf(
  runtime: Runtime | undefined,
  context: RequestContext | undefined,
  headers: HeaderReader,
): GuardSession {
  if (!runtime || !context || runtime.config.mode === 'off')
    return { headers, ip: undefined, report: () => false };
  const request = requestOf(context);
  return {
    headers: request.headers,
    ip: clientIp(request, runtime.config.trustProxy),
    report: (rule, match) =>
      reportSinkMatch(runtime, context, rule, match, false, false) !== undefined,
    onError: runtime.onError,
    setUser: (id) => setUser({ id }),
  };
}
