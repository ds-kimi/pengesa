import { SINK_RULES } from '../../../packages/core/src/detect/rules.ts';
import { ENGINE_RULES } from '../../../packages/core/src/rules/rule.ts';
import { defaultRules, serverRules } from '../../../packages/rules/src/index.ts';

export interface RuleFacts {
  id: string;
  level: 'stable' | 'preview';
  /** Where the code says that it looks. Rules of the engine do not say. */
  looksAt?: string;
}

const PHASES = {
  request: 'the request line and the headers',
  body: 'the body',
} as const;

function requestRules(): RuleFacts[] {
  const all = [...defaultRules, ...serverRules];
  return [...new Set(all.map(({ id }) => id))].map((id) => {
    const same = all.filter((rule) => rule.id === id);
    const phases = [...new Set(same.map(({ phase }) => PHASES[phase]))];
    return { id, level: same[0]?.level ?? 'preview', looksAt: phases.join(', and ') };
  });
}

/** Every built-in rule, read from the code of the package. */
export const ruleFacts: ReadonlyMap<string, RuleFacts> = new Map(
  [
    ...Object.values(SINK_RULES).map((rule) => ({
      ...rule,
      looksAt: 'the call about to be made, on Node',
    })),
    ...Object.values(ENGINE_RULES),
    ...requestRules(),
  ].map((rule) => [rule.id, rule]),
);
