import type { ServerResponse } from 'node:http';
import type { RequestContext } from '../../context/context.ts';
import { getRuntime } from '../../runtime/runtime.ts';

/**
 * Refuses the request of `context` for good, and has `write` tell the client.
 * It stays refused when that fails: with a header hook of the application
 * that throws, for one, the handler or the dangerous call would go on. The
 * client then gets a closed connection, from `cut`.
 */
export function refuse(context: RequestContext, write: () => void, cut: () => void): true {
  context.refused = true;
  try {
    write();
  } catch (error) {
    getRuntime()?.onError(error);
    cut();
  }
  return true;
}

/** Ends with `body`, or with none on a server whose `rejectNonStandardBodyWrites` throws on it for HEAD. */
export function endWith(res: ServerResponse, body: string): void {
  try {
    res.end(body);
  } catch (error) {
    if ((error as { code?: string }).code !== 'ERR_HTTP_BODY_NOT_ALLOWED') throw error;
    res.end();
  }
}
