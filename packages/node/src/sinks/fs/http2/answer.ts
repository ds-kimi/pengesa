import type { ServerHttp2Stream } from 'node:http2';
import { state } from '../../../runtime/runtime.ts';
import { ownerOf, type Proto, patchMethod } from '../../db/classes.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { checkPaths } from '../check.ts';

/** Reports a block the way Node reports a file it cannot open, or answers when nobody listens. */
function refuse(stream: ServerHttp2Stream, error: Error, options: unknown): void {
  const { onError } = (options ?? {}) as { onError?: unknown };
  process.nextTick(() => {
    if (typeof onError === 'function') onError.call(stream, error);
    else if (!stream.headersSent && !stream.destroyed) {
      stream.respond({ ':status': 403 });
      stream.end();
    }
  });
}

function wrapAnswer(original: AnyMethod): AnyMethod {
  return standIn(function respondWithFile(this: unknown, ...args: unknown[]) {
    const blocked = checkPaths(args, 1, 'readFile');
    if (blocked) return refuse(this as ServerHttp2Stream, blocked, args[2]);
    return original.apply(this, args);
  }, original);
}

/**
 * Checks the path given to `respondWithFile` of an HTTP/2 stream, which
 * Node opens without the exported `fs.open`. The class is not exported: it is
 * reached from the first stream. Nothing is done when the `fs` hook was left out.
 */
export function watchFileAnswers(stream: ServerHttp2Stream): void {
  if (!state().hooks.has('fs') || isPatched(stream.respondWithFile)) return;
  patchMethod(
    ownerOf(stream as unknown as Proto, 'respondWithFile'),
    'respondWithFile',
    wrapAnswer,
  );
}
