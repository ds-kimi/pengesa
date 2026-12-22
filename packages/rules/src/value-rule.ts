import type { NormalizedRequest, Rule, RuleContext, RuleMatch, UserValue } from '@pengesa/core';

export interface ValueRuleSpec {
  /** Permanent id. Never renamed or reused. */
  id: string;
  description: string;
  /** Why this text is suspicious, or undefined. Called for each decoded form of a value. */
  looks?: (text: string) => string | undefined;
  /** For rules that need the name of the field as well; called once per value. */
  looksAt?: (value: UserValue) => string | undefined;
  /** Sources the rule reads; all of them when left out. */
  sources?: ReadonlyArray<UserValue['source']>;
}

/** Decoded forms tried per value; the first ones are the plainest. */
const MAX_FORMS = 6;

function reasonFor(
  spec: ValueRuleSpec,
  value: UserValue,
  context: RuleContext,
): string | undefined {
  const direct = spec.looksAt?.(value);
  if (direct || !spec.looks) return direct;
  const forms = context.variants(value.value);
  for (let i = 0; i < forms.length && i < MAX_FORMS; i++) {
    const reason = spec.looks(forms[i] as string);
    if (reason) return reason;
  }
  return undefined;
}

function check(
  spec: ValueRuleSpec,
  request: NormalizedRequest,
  context: RuleContext,
  body: boolean,
): RuleMatch | undefined {
  for (const value of request.values) {
    if ((value.source === 'body') !== body) continue;
    if (spec.sources && !spec.sources.includes(value.source)) continue;
    const reason = reasonFor(spec, value, context);
    if (reason) return { reason, source: value.source, key: value.key, value: value.value };
  }
  return undefined;
}

/**
 * A request-layer rule that looks at each client-controlled value. Such a
 * rule ships as `preview`: it flags and never blocks, because the same text
 * is an attack in one place and a forum post in another, and only the sink
 * layer can tell (see D1 in docs/design.md).
 *
 * It comes as two rules under one id. A server learns the request line and
 * headers before the body, and runs the `request` phase then; the second
 * rule covers the body values once they are known. Their value sets do not
 * overlap, so one value is never reported twice.
 */
export function valueRule(spec: ValueRuleSpec): Rule[] {
  const { id, description } = spec;
  return (['request', 'body'] as const).map((phase) => ({
    id,
    level: 'preview',
    phase,
    description,
    check: (request, context) => check(spec, request, context, phase === 'body'),
  }));
}
