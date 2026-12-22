import {
  blockedError,
  buildCandidates,
  type Candidate,
  detectSsrf,
  ENGINE_RULES,
  type NormalizedRequest,
  type OutboundAllow,
  pathSegments,
  type RuleMatch,
  SINK_RULES,
} from '@pengesa/core';
import type { SinkReporter } from './report.ts';

/** The shape of `fetch`, without the extras some runtimes add to it. */
export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

// Headers in which a browser or a proxy names the site it is talking to.
// They name the application itself on every request, so a call back to the
// same origin is not the client's choice because of them.
const SITE_HEADERS = new Set(['host', 'x-forwarded-host', 'origin', 'referer']);

interface Target {
  host: string;
  port: number;
}

/** Undefined for what is no address: `fetcher` raises its own error for it. */
function targetOf(input: string | URL | Request): Target | undefined {
  // Not `instanceof`: a `Request` of undici or of a polyfill is another class.
  const text = typeof input === 'object' && 'url' in input ? input.url : String(input);
  if (!URL.canParse(text)) return undefined;
  const url = new URL(text);
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
  // `URL` keeps the brackets of an IPv6 host; the classifier wants the address.
  return { host: url.hostname.replace(/^\[|\]$/g, ''), port };
}

/** Whether `target` is the site the request was sent to. */
function isSelf(request: NormalizedRequest, target: Target): boolean {
  const site = `http://${request.headers.get('host') ?? 'localhost'}`;
  // The client writes this header: one that is no host names no site, and
  // must not end the check.
  if (!URL.canParse(site)) return false;
  const own = new URL(site);
  const ports = own.port ? [Number(own.port)] : [80, 443];
  return own.hostname.replace(/^\[|\]$/g, '') === target.host && ports.includes(target.port);
}

function candidatesFor(request: NormalizedRequest, target: Target) {
  const all = buildCandidates([...request.values, ...pathSegments(request.rawPath)]);
  return isSelf(request, target)
    ? all.filter((c: Candidate) => c.source !== 'header' || !SITE_HEADERS.has(c.key))
    : all;
}

/** What the call is refused or reported for: a request-chosen host, else an unlisted one. */
function verdictOf(
  request: NormalizedRequest,
  target: Target,
  allow: OutboundAllow | undefined,
): { rule: { id: string; level: 'stable' | 'preview' }; match: RuleMatch } | undefined {
  const ssrf = detectSsrf(target, candidatesFor(request, target));
  if (ssrf) return { rule: SINK_RULES.ssrf, match: ssrf };
  if (!allow || allow(target.host, target.port)) return undefined;
  const reason = `connection to ${target.host}:${target.port}, which is not on outbound.allow (fetch)`;
  return { rule: ENGINE_RULES.outboundDeny, match: { reason } };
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
 * With `allow` (from `outbound.allow`), a host missing from it is reported
 * under `outbound.deny`, and refused when that rule blocks.
 */
export function guardFetch(
  fetcher: Fetch,
  request: () => Promise<NormalizedRequest>,
  report: SinkReporter,
  allow: OutboundAllow | undefined,
  onError: (error: unknown) => void,
): Fetch {
  return async (input, init) => {
    let blocked: { ruleId: string; reason: string } | undefined;
    try {
      const normalized = await request();
      const target = targetOf(input);
      const found = target && verdictOf(normalized, target, allow);
      blocked = found && report(normalized, found.rule, found.match);
    } catch (error) {
      onError(error);
    }
    if (blocked) throw blockedError(blocked.ruleId, blocked.reason);
    return fetcher(input, init);
  };
}
