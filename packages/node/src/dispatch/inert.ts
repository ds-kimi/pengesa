import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';

const CHAINED = [
  'setHeader',
  'setHeaders',
  'appendHeader',
  'removeHeader',
  'writeHead',
  'flushHeaders',
  'addTrailers',
  'writeContinue',
  'writeProcessing',
  'writeEarlyHints',
] as const;

const STREAM = [
  'respond',
  'respondWithFile',
  'respondWithFD',
  'additionalHeaders',
  'sendTrailers',
] as const;

function silence(target: Record<string, unknown>, names: readonly string[], self: object): void {
  for (const name of names) target[name] = () => self;
  const done = (answer: unknown, ...args: unknown[]) => {
    const last = args.at(-1);
    if (typeof last === 'function') queueMicrotask(last as () => void);
    return answer;
  };
  target.write = done.bind(undefined, true);
  target.end = done.bind(undefined, self);
}

/**
 * Makes a response that was already answered ignore everything after. A
 * framework that goes on to write its own error page would otherwise throw
 * `ERR_HTTP_HEADERS_SENT` or emit a write-after-end error.
 */
export function makeInert(res: ServerResponse): void {
  silence(res as unknown as Record<string, unknown>, CHAINED, res);
  // `res.end(await work())` reads `res.end` before the work runs, so the
  // original method can still be called after this. Its write-after-end
  // error is emitted on the response, and an error nobody listens for
  // stops the process: one blocked request must not be able to do that.
  res.on('error', () => {});
}

/** The same for an HTTP/2 stream, whose handler may be about to answer. */
export function makeStreamInert(stream: ServerHttp2Stream): void {
  silence(stream as unknown as Record<string, unknown>, STREAM, stream);
  stream.on('error', () => {});
}
