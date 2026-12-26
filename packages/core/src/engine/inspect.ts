import type { Detectors } from '../detectors/run/compile.ts';
import { detectorFindings } from '../detectors/run/findings.ts';
import { resolveClientIp } from '../ip/client.ts';
import { parseIp } from '../ip/parse.ts';
import { countFailures } from '../ratelimit/limiter.ts';
import { normalizeRequest } from '../request/normalize.ts';
import { callsOf } from '../request/readings/guarded.ts';
import { pathReadings } from '../request/readings/readings.ts';
import type { NormalizedRequest, RequestLike } from '../request/types.ts';
import { isSkipped, type Skips } from '../rules/allow.ts';
import { type Decision, decide, type Finding } from '../rules/decision.ts';
import { createRuleContext, type EvaluateOptions, evaluateRules } from '../rules/evaluate.ts';
import { ENGINE_RULES, type Phase, type Rule } from '../rules/rule.ts';
import { waveBlockFinding, waveFinding } from '../waves/finding.ts';
import type { WaveTracker } from '../waves/tracker.ts';
import { createBudget } from './budget.ts';
import { addressFinding, type EngineChecks, rateLimitFinding, userDenyFinding } from './checks.ts';

export interface Inspector extends EngineChecks {
  rules: readonly Rule[];
  detectors: Detectors | undefined;
  waves: WaveTracker;
  allow(request: NormalizedRequest, ip: ParsedIpOrNull): Skips;
}

type ParsedIpOrNull = ReturnType<typeof parseIp>;

/** Client address of a normalised request under the configured proxy trust. */
export function clientIp(
  request: NormalizedRequest,
  trust: EngineChecks['config']['trustProxy'],
): string | undefined {
  return resolveClientIp(
    {
      platformIp: request.platformIp,
      socketIp: request.socketIp,
      forwardedFor: request.headers.get('x-forwarded-for'),
    },
    trust,
  );
}

/** Runs the rules phase by phase into `findings`, until one blocks. */
function runPhases(
  inspector: Inspector,
  phases: readonly Phase[],
  request: NormalizedRequest,
  limits: Pick<EvaluateOptions, 'skips' | 'overBudget'>,
  findings: Finding[],
): { timedOut: boolean; errors: string[] } {
  const { config, rules } = inspector;
  const options = { ...limits, config, denyUserAgents: config.denyUserAgents };
  const context = createRuleContext(config.denyUserAgents);
  const errors: string[] = [];
  let timedOut = false;
  for (const phase of phases) {
    if (findings.some((f) => f.action === 'block')) break;
    const result = evaluateRules(rules, phase, request, options, context);
    findings.push(...result.findings);
    timedOut ||= result.timedOut;
    errors.push(...result.errors);
  }
  return { timedOut, errors };
}

/**
 * Runs every check on a normalised request: deny list, rate limits, then the
 * rules of the given phases. Throws on internal errors; the caller fails open.
 */
export async function inspectRequest(
  inspector: Inspector,
  request: NormalizedRequest,
  phases: readonly Phase[],
): Promise<Decision> {
  const ip = clientIp(request, inspector.config.trustProxy);
  const parsed = ip === undefined ? null : parseIp(ip);
  const paths = [...pathReadings(request.rawPath), ...callsOf(request).paths];
  const skips = inspector.allow(request, parsed);
  const denied =
    addressFinding(inspector, paths, parsed, ip, skips) ?? waveBlockFinding(inspector, ip, skips);
  const findings = denied ? [denied] : [];
  const counts = phases.includes('request');
  const limited = counts ? await rateLimitFinding(inspector, request, { ip }, skips) : {};
  if (limited.finding) findings.push(limited.finding);
  // Starts here: the time a shared store took to answer is not the rules' to pay for.
  const overBudget = createBudget(inspector.config.timeBudgetMs);
  const limits = { config: inspector.config, skips, overBudget };
  const rules = runPhases(inspector, phases, request, limits, findings);
  // They read the body, so they wait for the phase in which it is there.
  if (phases.includes('body')) detectorFindings(inspector.detectors, request, ip, limits, findings);
  const wave = waveFinding(inspector, ip, request.path, findings, skips);
  if (wave) findings.push(wave);
  return decide(findings, {
    ip,
    error: findings.length ? undefined : limited.error,
    timedOut: rules.timedOut || undefined,
    ruleErrors: rules.errors.length ? rules.errors : undefined,
  });
}

/**
 * The checks that wait for the user: `deny.users`, then the rate limits
 * keyed by user. Runs when `setUser` names the user, since the request
 * layer runs before the application knows who is calling.
 */
export async function inspectUser(
  inspector: Inspector,
  request: NormalizedRequest,
  user: string,
): Promise<Decision> {
  const ip = clientIp(request, inspector.config.trustProxy);
  const parsed = ip === undefined ? null : parseIp(ip);
  const skips = inspector.allow(request, parsed);
  const findings: Finding[] = [];
  const denied = userDenyFinding(inspector, user, skips);
  if (denied) findings.push(denied);
  const limited = denied
    ? undefined
    : await rateLimitFinding(inspector, request, { ip, user }, skips);
  if (limited?.finding) findings.push(limited.finding);
  return decide(findings, { ip, user, error: findings.length ? undefined : limited?.error });
}

/**
 * Counts a failed response (status 400 or more) against the `failures`
 * limits: under the address and function keys, and the user's when known.
 * One that `allow` takes out of the limits is not counted: the missing files
 * of a page would lock its visitors out of the login.
 */
export async function recordFailure(
  inspector: Inspector,
  request: RequestLike,
  user: string | undefined,
): Promise<void> {
  if (inspector.config.mode === 'off') return;
  const normalized = normalizeRequest(request);
  const ip = clientIp(normalized, inspector.config.trustProxy);
  const skips = inspector.allow(normalized, ip === undefined ? null : parseIp(ip));
  if (isSkipped(skips, ENGINE_RULES.rateLimit.id)) return;
  const { limits, store } = inspector;
  await countFailures(limits, store, normalized, { ip }, inspector.now());
  if (user !== undefined)
    await countFailures(limits, store, normalized, { ip, user }, inspector.now());
}
