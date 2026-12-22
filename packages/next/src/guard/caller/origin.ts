import { ENGINE_RULES } from '@pengesa/core';
import type { GuardSession } from '../../scope/types.ts';

function hostOf(origin: string): string | undefined {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * `host` as `origin` would write it. Some proxies send `app.example:443`,
 * and a browser leaves the default port of its scheme out.
 */
function asIn(origin: string, host: string): string {
  return hostOf(`${origin.split(':', 1)[0]}://${host}`) ?? host;
}

/**
 * The hosts this request may come from: the one it was sent to, and the
 * ones the application lists. `x-forwarded-host` is what a proxy in front
 * of Next sets; Next's own server action check reads it the same way.
 */
function expectedHosts(session: GuardSession, allowed: readonly string[]): string[] {
  const sent = session.headers.get('x-forwarded-host') ?? session.headers.get('host');
  const own = sent?.split(',')[0]?.trim().toLowerCase();
  return [...(own ? [own] : []), ...allowed.map((host) => host.toLowerCase())];
}

/**
 * Cross-site request check. A browser sends `Origin` with every POST, so a
 * request from another site shows a foreign host there. A request with no
 * `Origin` did not come from a browser page and cannot carry a victim's
 * cookies by itself, so it passes; so does one with `Origin: null` only
 * when the application allows `null`. True when the call must stop.
 */
export function refusedOrigin(session: GuardSession, allowed: readonly string[] = []): boolean {
  const origin = session.headers.get('origin');
  if (!origin) return false;
  const host = origin === 'null' ? 'null' : hostOf(origin);
  const expected = expectedHosts(session, allowed);
  if (host !== undefined && expected.some((own) => own === host || asIn(origin, own) === host))
    return false;
  return session.report(ENGINE_RULES.origin, {
    reason: `request from another site (Origin: ${origin})`,
    source: 'header',
    key: 'origin',
    value: origin,
  });
}
