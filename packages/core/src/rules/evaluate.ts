import type { ResolvedConfig } from '../config/types.ts';
import { variants } from '../decode/variants.ts';
import type { NormalizedRequest } from '../request/types.ts';
import { isSkipped, type Skips } from './allow.ts';
import { actionFor, type Finding } from './decision.ts';
import type { Phase, Rule, RuleContext, RuleMatch } from './rule.ts';

export interface EvaluateOptions {
  config: Pick<ResolvedConfig, 'mode' | 'rules' | 'forcedByEnv'>;
  /** `deny.userAgents`, handed to the rules through their context. */
  denyUserAgents?: readonly string[];
  skips: Skips;
  /** True once the time budget is spent; checked between rules. */
  overBudget(): boolean;
}

/** A rule context whose decoded variants are computed once per value. */
export function createRuleContext(denyUserAgents: readonly string[] = []): RuleContext {
  const cache = new Map<string, readonly string[]>();
  return {
    denyUserAgents,
    variants(value) {
      let found = cache.get(value);
      if (!found) {
        found = variants(value);
        cache.set(value, found);
      }
      return found;
    },
  };
}

/** Turns a rule match into a finding, or undefined when the rule is off. */
export function toFinding(
  config: EvaluateOptions['config'],
  rule: Pick<Rule, 'id' | 'level'>,
  match: RuleMatch,
): Finding | undefined {
  const { action, wouldBlock } = actionFor(config, rule.id, rule.level);
  if (action === 'off') return undefined;
  return { ruleId: rule.id, level: rule.level, action, wouldBlock, ...match };
}

/**
 * Runs the rules of one phase. Stops at the first blocking finding, or when
 * the time budget is spent (`timedOut`). A rule that throws is skipped: one
 * broken rule must not break the request.
 */
export function evaluateRules(
  rules: readonly Rule[],
  phase: Phase,
  request: NormalizedRequest,
  options: EvaluateOptions,
  context: RuleContext = createRuleContext(),
): { findings: Finding[]; timedOut: boolean; errors: string[] } {
  const findings: Finding[] = [];
  const errors: string[] = [];
  for (const rule of rules) {
    if (rule.phase !== phase || isSkipped(options.skips, rule.id)) continue;
    if (options.overBudget()) return { findings, timedOut: true, errors };
    if (actionFor(options.config, rule.id, rule.level).action === 'off') continue;
    let match: RuleMatch | null | undefined;
    try {
      match = rule.check(request, context);
    } catch (error) {
      errors.push(`${rule.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const finding = match ? toFinding(options.config, rule, match) : undefined;
    if (finding) findings.push(finding);
    if (finding?.action === 'block') break;
  }
  return { findings, timedOut: false, errors };
}
