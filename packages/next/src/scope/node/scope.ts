import { blockedError } from '@pengesa/core';
import { currentContext, runWithContext } from '@pengesa/node';
import { getRuntime } from '@pengesa/node/internal';
import { requestLikeOf } from '../../proxy/read.ts';
import { blockedFetchResponse } from '../../proxy/respond.ts';
import { actionHeaders, NO_HEADERS } from '../headers.ts';
import type { Scope } from '../types.ts';
import { actionRequest, enter } from './enter.ts';
import { sessionOf } from './session.ts';

/** Guards on the Node runtime, where they share the context dispatch started. */
export const nodeScope: Scope = {
  async route(request, fn) {
    const runtime = getRuntime();
    const existing = currentContext();
    if (!runtime || existing || runtime.config.mode === 'off')
      return fn(sessionOf(runtime, existing, request.headers));
    const like = await requestLikeOf(request, runtime.config.maxBodyBytes).catch(() => ({
      method: request.method,
      url: request.url,
      headers: request.headers,
    }));
    const entered = await enter(runtime, like);
    if (typeof entered === 'string')
      return blockedFetchResponse(request, entered, runtime.blockResponse);
    return runWithContext(entered, () => fn(sessionOf(runtime, entered, request.headers)));
  },
  async action(args, fn) {
    const runtime = getRuntime();
    const existing = currentContext();
    if (!runtime || existing || runtime.config.mode === 'off')
      return fn(sessionOf(runtime, existing, (await actionHeaders()) ?? NO_HEADERS));
    const entered = await enter(runtime, await actionRequest(args));
    if (typeof entered === 'string') throw blockedError(entered, 'refused by the request layer');
    return runWithContext(entered, () => fn(sessionOf(runtime, entered, NO_HEADERS)));
  },
  blocked: (request, ruleId) => blockedFetchResponse(request, ruleId, getRuntime()?.blockResponse),
};
