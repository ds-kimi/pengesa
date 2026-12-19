import { type Finding, SINK_RULES } from '@pengesa/core';
import { isIncomplete } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from './report.ts';

/**
 * Reports, once per request, a dangerous call made while part of the
 * request was out of sight. The call was compared with what was captured
 * and nothing matched; what was not captured could not be compared.
 * `what` says which call, for the event: "a query ran (pg)".
 */
export function reportUntracked(
  runtime: Runtime,
  context: RequestContext,
  what: string,
): Finding | undefined {
  if (context.untrackedReported || !isIncomplete(context)) return undefined;
  context.untrackedReported = true;
  return reportSinkMatch(runtime, context, SINK_RULES.untracked, {
    reason: `${what} for a request with more input than is tracked`,
    source: 'body',
    key: '',
    value: '',
  });
}
