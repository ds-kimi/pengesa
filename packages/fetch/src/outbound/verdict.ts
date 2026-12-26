import {
  type Candidate,
  classifyHost,
  detectSsrf,
  ENGINE_RULES,
  type NormalizedRequest,
  type OutboundAllow,
  type RuleMatch,
  SINK_RULES,
  type SinkMatch,
} from '@pengesa/core';
import { type Compared, lookPast, newCompared } from './past.ts';
import { isSelf, type Target } from './target.ts';

/** The rule a call is refused or reported for. */
export interface Verdict {
  rule: { id: string; level: 'stable' | 'preview' };
  match: RuleMatch;
}

// Headers in which a browser or a proxy names the site it is talking to.
// They name the application itself on every request, so a call back to the
// same origin is not the client's choice because of them.
const SITE_HEADERS = new Set(['host', 'x-forwarded-host', 'origin', 'referer']);

const known = new WeakMap<NormalizedRequest, Compared>();

/** What the calls made for `request` are compared with. */
export function comparedOf(request: NormalizedRequest): Compared {
  const compared = known.get(request) ?? newCompared(request);
  known.set(request, compared);
  return compared;
}

/** The value that named the file, whatever the application wrote after it. */
function namesFile(file: string, candidates: readonly Candidate[]): SinkMatch | undefined {
  const candidate = candidates.find(({ text }) => {
    if (!text.includes(':') || !URL.canParse(text)) return false;
    const { protocol, href } = new URL(text);
    return protocol === 'file:' && file.startsWith(href);
  });
  return candidate && { reason: 'request value names a file: address', candidate };
}

/** Undefined when no value steered the call; `unsure` when some were not compared. */
function steeredBy(compared: Compared, target: Target): SinkMatch | 'unsure' | undefined {
  const { request } = compared;
  const { file } = target;
  // Whatever names it, a public host is not refused.
  if (file === undefined && classifyHost(target.host) === 'public') return undefined;
  const self = file === undefined && isSelf(request, target);
  const detect = (all: readonly Candidate[]) => {
    if (file !== undefined) return namesFile(file, all);
    const own = (c: Candidate) => c.source === 'header' && SITE_HEADERS.has(c.key);
    return detectSsrf(target, self ? all.filter((c) => !own(c)) : all);
  };
  const kept = detect(compared.candidates);
  if (kept) return kept;
  const past = lookPast(compared, file ?? target.host, file ? 'written' : 'host', detect);
  return past.found ?? (past.whole && !request.bodyTruncated ? undefined : 'unsure');
}

/** What the call is refused or reported for: a host the request chose, an unlisted one, or input out of sight. */
export function verdictOf(
  compared: Compared,
  target: Target,
  allow: OutboundAllow | undefined,
): Verdict | undefined {
  const steered = steeredBy(compared, target);
  if (steered && steered !== 'unsure') {
    const { source, key, original: value } = steered.candidate;
    return { rule: SINK_RULES.ssrf, match: { reason: steered.reason, source, key, value } };
  }
  if (allow && !allow(target.host, target.port)) {
    const where = target.file ? 'a file: address' : `${target.host}:${target.port}`;
    const reason = `connection to ${where}, which is not on outbound.allow (fetch)`;
    return { rule: ENGINE_RULES.outboundDeny, match: { reason } };
  }
  if (!steered) return undefined;
  const reason =
    'an outbound connection was made (fetch) for a request with more input than is tracked: its body was not read whole, or has more values than could be compared';
  return { rule: SINK_RULES.untracked, match: { reason, source: 'body', key: '', value: '' } };
}
