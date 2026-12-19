import { resolveClientIp } from '../ip/client.ts';
import { parseIp } from '../ip/parse.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { Skips } from '../rules/allow.ts';
import { type Decision, decide, type Finding } from '../rules/decision.ts';
import { createRuleContext, type EvaluateOptions, evaluateRules } from '../rules/evaluate.ts';
import type { Phase, Rule } from '../rules/rule.ts';
import { createBudget } from './budget.ts';
import { denyFinding, type EngineChecks, rateLimitFinding } from './checks.ts';

export interface Inspector extends EngineChecks {
  rules: readonly Rule[];
  allow(path: string, ip: ParsedIpOrNull): Skips;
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
  rules: readonly Rule[],
  phases: readonly Phase[],
  request: NormalizedRequest,
  options: EvaluateOptions,
  findings: Finding[],
): { timedOut: boolean; errors: string[] } {
  const context = createRuleContext();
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
  const overBudget = createBudget(inspector.config.timeBudgetMs);
  const ip = clientIp(request, inspector.config.trustProxy);
  const parsed = ip === undefined ? null : parseIp(ip);
  const skips = inspector.allow(request.path, parsed);
  const findings: Finding[] = [];
  const denied = denyFinding(inspector, parsed, ip, skips);
  if (denied) findings.push(denied);
  const limited = phases.includes('request')
    ? await rateLimitFinding(inspector, request, ip, skips)
    : undefined;
  if (limited) findings.push(limited);
  const rules = runPhases(
    inspector.rules,
    phases,
    request,
    { config: inspector.config, skips, overBudget },
    findings,
  );
  return decide(findings, {
    ip,
    timedOut: rules.timedOut || undefined,
    ruleErrors: rules.errors.length ? rules.errors : undefined,
  });
}
