import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';

/** What a request is answered on. A raw HTTP/2 stream says its status in the headers it sent. */
type Answer = ServerResponse | ServerHttp2Stream;

function statusOf(answer: Answer): number {
  if ('statusCode' in answer) return answer.statusCode;
  return Number(answer.sentHeaders?.[':status'] ?? 0);
}

/**
 * Counts the request against `count: 'failures'` limits when its response
 * finishes with a status of 400 or more. A refusal pengesa answered itself
 * is not counted: it would keep the client locked out for good. `contextOf`
 * is asked at the end, when the user is known.
 */
export function watchFailures(
  runtime: Runtime,
  answer: Answer | undefined,
  contextOf: () => RequestContext,
): void {
  if (!answer || !runtime.countsFailures) return;
  answer.once('finish', () => {
    const context = contextOf();
    if (context.refused || statusOf(answer) < 400) return;
    void runtime.engine.countFailure(context.head, context.user?.id);
  });
}
