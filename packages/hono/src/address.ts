import type { ClientAddress } from '@pengesa/fetch';
import type { HonoContext } from './shapes.ts';

interface RuntimeEnv {
  /** `@hono/node-server`: the Node request. */
  incoming?: { socket?: { remoteAddress?: string } };
  /** `Deno.serve`: the handler info. */
  remoteAddr?: { hostname?: string };
  /** `Bun.serve`: the server. */
  requestIP?: (request: Request) => { address?: string } | null;
}

// Cloudflare sets this header on every request that reaches a Worker and
// overwrites any value the client sent, so there it is the platform's word.
// Anywhere else a client can send it, so it is read on workerd only.
function onWorkers(): boolean {
  return (
    (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ===
    'Cloudflare-Workers'
  );
}

/**
 * The client address each runtime gives without configuration. On Node,
 * Bun and Deno it is the peer of the connection, which `trustProxy` may
 * look past; on Workers it is the address Cloudflare saw.
 */
export function addressOf(c: HonoContext): ClientAddress | undefined {
  if (onWorkers()) return c.req.raw.headers.get('cf-connecting-ip') ?? undefined;
  const env = (c.env ?? {}) as RuntimeEnv;
  const socketIp =
    env.incoming?.socket?.remoteAddress ??
    env.remoteAddr?.hostname ??
    (typeof env.requestIP === 'function' ? env.requestIP(c.req.raw)?.address : undefined);
  return socketIp === undefined ? undefined : { socketIp };
}
