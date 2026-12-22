import type { RequestContext } from '../../context/context.ts';
import { refuseCall } from '../call.ts';

const HOOK = 'net.connect';

/**
 * Runs the application's `outbound` detectors on a connection, or on a
 * request about to use an open one. A host and port is one call per request.
 */
export function detectOutbound(
  context: RequestContext | undefined,
  name: string,
  port: number | undefined,
): Error | undefined {
  const host = name.toLowerCase();
  return refuseCall(context, 'outbound', HOOK, () => ({ host, port }), `${host}:${port ?? ''}`);
}
