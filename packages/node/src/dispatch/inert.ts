import type { ServerResponse } from 'node:http';

const CHAINED = [
  'setHeader',
  'appendHeader',
  'removeHeader',
  'writeHead',
  'flushHeaders',
  'addTrailers',
  'writeContinue',
  'writeProcessing',
  'writeEarlyHints',
] as const;

function callLast(args: unknown[]): void {
  const last = args[args.length - 1];
  if (typeof last === 'function') queueMicrotask(last as () => void);
}

/**
 * Makes a response that was already answered ignore everything after. A
 * framework that goes on to write its own error page would otherwise throw
 * `ERR_HTTP_HEADERS_SENT` or emit a write-after-end error.
 */
export function makeInert(res: ServerResponse): void {
  const target = res as unknown as Record<string, unknown>;
  for (const name of CHAINED) target[name] = () => res;
  target.write = (...args: unknown[]) => {
    callLast(args);
    return true;
  };
  target.end = (...args: unknown[]) => {
    callLast(args);
    return res;
  };
}
