import {
  blockedError,
  buildCandidates,
  type Candidate,
  detectSsrf,
  type NormalizedRequest,
  pathSegments,
  SINK_RULES,
} from '@pengesa/core';
import type { SinkReporter } from './report.ts';

/** The shape of `fetch`, without the extras some runtimes add to it. */
export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

// Headers in which a browser or a proxy names the site it is talking to.
// They name the application itself on every request, so a call back to the
// same origin is not the client's choice because of them.
const SITE_HEADERS = new Set(['host', 'x-forwarded-host', 'origin', 'referer']);

function targetOf(input: string | URL | Request): { host: string; port: number } {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
  // `URL` keeps the brackets of an IPv6 host; the classifier wants the address.
  return { host: url.hostname.replace(/^\[|\]$/g, ''), port };
}

function candidatesFor(request: NormalizedRequest, target: { host: string; port: number }) {
  const all = buildCandidates([...request.values, ...pathSegments(request.rawPath)]);
  const own = new URL(`http://${request.headers.get('host') ?? 'localhost'}`);
  const ports = own.port ? [Number(own.port)] : [80, 443];
  const self = own.hostname.replace(/^\[|\]$/g, '') === target.host && ports.includes(target.port);
  return self
    ? all.filter((c: Candidate) => c.source !== 'header' || !SITE_HEADERS.has(c.key))
    : all;
}

/**
 * Wraps `fetcher` so that a call to a host that a value of `request` named,
 * and that is not public, is reported and, in block mode, refused with a
 * `PENGESA_BLOCKED` error before it is sent.
 *
 * There is no DNS lookup on these runtimes, so the host is classed by its
 * text: an address, `localhost`, a metadata name. A public name that
 * resolves to a private address, and a redirect to one, are not caught here
 * (see docs/limits.md); on Node the connect-level check covers both.
 */
export function guardFetch(
  fetcher: Fetch,
  request: () => Promise<NormalizedRequest>,
  report: SinkReporter,
): Fetch {
  return async (input, init) => {
    let blocked: { ruleId: string; reason: string } | undefined;
    try {
      const normalized = await request();
      const target = targetOf(input);
      const match = detectSsrf(target, candidatesFor(normalized, target));
      blocked = match && report(normalized, SINK_RULES.ssrf, match);
    } catch {
      // Fail open: an input this check cannot read is left to `fetcher`,
      // which raises its own error for it.
    }
    if (blocked) throw blockedError(blocked.ruleId, blocked.reason);
    return fetcher(input, init);
  };
}
