import type { ResolvedConfig } from '../config/types.ts';
import type { Rule } from './rule.ts';

/**
 * Config problems only the loaded rules and the runtime can see: a
 * `failures` limit where responses are not reported, a list no loaded rule
 * applies, or a value a rule does not understand.
 */
export function runtimeProblems(
  config: ResolvedConfig,
  rules: readonly Rule[],
  countsFailures: boolean,
): string[] {
  const problems = rules.flatMap((rule) => rule.checkConfig?.(config) ?? []);
  const failures = config.rateLimits.findIndex((limit) => limit.count === 'failures');
  if (failures >= 0 && !countsFailures)
    problems.push(
      `rateLimits[${failures}].count "failures" needs to see the response status, which only Node does (install, register, the adapters on Node); use count "all" here`,
    );
  if (config.denyUserAgents.length && !rules.some((rule) => rule.id === 'ua.deny'))
    problems.push('deny.userAgents is set but the rule ua.deny is not loaded');
  return problems;
}
