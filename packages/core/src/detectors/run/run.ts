import { clientKey } from '../../ratelimit/key.ts';
import type { NormalizedRequest } from '../../request/types.ts';
import type { Level } from '../../rules/rule.ts';
import type { DetectorCalls, DetectorKind, DetectorMatch } from '../types.ts';
import { requestView } from '../view/request.ts';
import type { Compiled, Detectors } from './compile.ts';
import { routerPaths } from './routes.ts';

/** Who and what a call belongs to. */
export interface Subject {
  /** The request, or the stand-in for a job: method `JOB`, its name as path. */
  request: NormalizedRequest;
  /** True for a job, and for a call made at startup. */
  job?: boolean;
  ip: string | undefined;
  user: string | undefined;
  tenant: string | undefined;
}

/** What a detector found, as a finding is made from it. */
export interface DetectorHit {
  /** Detectors start in monitor, like every preview rule. */
  rule: { id: string; level: Level };
  match: { reason: string; value: string | undefined };
  /** True when the detector is not sure: reported, never blocked. */
  unsure: boolean;
}

/** The `:name` segments when a route of the detector names this request, in any reading of its path. */
function paramsOf({ matches }: Compiled, { request, job }: Subject) {
  const { method, path } = request;
  if (job) return matches(method, path, job);
  for (const reading of routerPaths(request)) {
    const found = matches(method, reading);
    if (found) return found;
  }
  return undefined;
}

/** Reads what a check returned; throws when it is not an answer. */
function answerOf(raw: unknown): DetectorMatch | undefined {
  if (raw === undefined || raw === null) return undefined;
  const answer = raw as Partial<DetectorMatch> & { then?: unknown };
  if (typeof answer.then === 'function')
    throw new Error('check returned a promise; it must be synchronous');
  if (typeof answer.reason !== 'string' || !answer.reason)
    throw new Error('check must return nothing or { reason }');
  return answer as DetectorMatch;
}

/** What the counts of a subject go by; nothing for a job without a user, or an address nobody knows. */
function clientOf({ ip, user }: Subject): string | undefined {
  if (user !== undefined) return `user ${user}`;
  return ip === undefined ? undefined : `ip ${clientKey(ip)}`;
}

function check<K extends DetectorKind>(
  compiled: Compiled,
  call: DetectorCalls[K],
  subject: Subject,
): DetectorHit | undefined {
  const { detector, faults, memory } = compiled;
  const { request, job, ip, user, tenant } = subject;
  if (faults.off) return undefined;
  const params = paramsOf(compiled, subject);
  if (!params) return undefined;
  try {
    const found = answerOf(
      detector.check({
        call,
        request: job ? undefined : requestView(request, ip, params),
        user,
        tenant,
        memory: memory.of(clientOf(subject)),
      }),
    );
    faults.passed();
    if (!found) return undefined;
    const value = found.value === undefined ? undefined : String(found.value);
    const rule = { id: detector.id, level: 'preview' } as const;
    return { rule, match: { reason: found.reason, value }, unsure: found.unsure === true };
  } catch (error) {
    faults.failed(error);
    return undefined;
  }
}

/**
 * Runs the detectors of one kind on a call, and hands each find to `stop`,
 * which says whether the call is refused; the rest are then skipped. Never
 * throws for a detector: one that fails lets the call through. There is no
 * time limit: a client that sends a large body would decide which checks of
 * the application are skipped.
 */
export function runDetectors<K extends DetectorKind, T>(
  detectors: Detectors,
  kind: K,
  call: DetectorCalls[K],
  subject: Subject,
  stop: (hit: DetectorHit) => T | undefined,
): T | undefined {
  for (const compiled of detectors.get(kind) ?? []) {
    const hit = check(compiled, call, subject);
    const refused = hit && stop(hit);
    if (refused) return refused;
  }
  return undefined;
}
