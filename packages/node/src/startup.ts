import { actionFor, type HookRecord, type ResolvedConfig, SINK_RULES } from '@pengesa/core';
import { hookReport } from './runtime/hooks.ts';
import type { Runtime } from './runtime/runtime.ts';

// Every other hook that is not listed here is a SQL driver.
const RULE_OF: Readonly<Record<string, readonly { id: string }[]>> = {
  'http.dispatch': [],
  mongodb: [SINK_RULES.nosqli],
  prisma: [SINK_RULES.sqli, SINK_RULES.nosqli],
  'prisma-filters': [SINK_RULES.nosqli],
  child_process: [SINK_RULES.shell],
  fs: [SINK_RULES.path],
  'net.connect': [SINK_RULES.ssrf],
  Function: [SINK_RULES.code],
  vm: [SINK_RULES.code],
  eval: [SINK_RULES.code],
};

/** A detection rule with the hooks in place that ask it, and what a match leads to. */
export interface RuleInUse {
  id: string;
  hooks: string[];
  action: 'off' | 'flag' | 'block';
}

/**
 * The detection rules of the hooks in place. `mode: 'block'` alone turns
 * none of them on, and somebody who does not know it believes to be protected.
 */
export function rulesInUse(
  hooks: readonly HookRecord[],
  config: Pick<ResolvedConfig, 'mode' | 'rules' | 'forcedByEnv'>,
): RuleInUse[] {
  const rules = new Map<string, RuleInUse>();
  for (const { name, status } of hooks) {
    const key = name.replace(/^guard:/, '');
    if (status === 'not-on-disk') continue;
    const asked = Object.hasOwn(RULE_OF, key) ? RULE_OF[key] : [SINK_RULES.sqli];
    for (const { id } of asked ?? []) {
      const { action } = actionFor(config, id, 'preview');
      const rule = rules.get(id) ?? { id, hooks: [], action };
      rule.hooks.push(name);
      rules.set(id, rule);
    }
  }
  return [...rules.values()];
}

/** The warning for mode `block` with every detection rule left to report, or undefined. */
export function blocksNothing(mode: string, rules: readonly RuleInUse[]): string | undefined {
  if (mode !== 'block' || !rules.length || rules.some(({ action }) => action === 'block')) return;
  const names = rules.map(({ id, hooks }) => `${id} (${hooks.join(', ')})`).join(', ');
  return `mode block, but no detection rule blocks: ${names} only report or are off. The mode alone turns on rate limits, deny lists and the cross-site check of guardAction and guardRoute (Next.js); each detection rule is set to 'block' by name in rules`;
}

/** One line that says what is on, in the words `doctor` uses. */
export function startupLine(runtime: Runtime): string {
  const { mode, forcedByEnv, warnings } = runtime.config;
  const parts = [`mode ${mode}${forcedByEnv ? ' (forced by PENGESA_MODE)' : ''}`];
  const { hooks } = hookReport();
  if (mode !== 'off') {
    const missing = hooks.filter((hook) => hook.status === 'not-on-disk');
    for (const hook of hooks) {
      if (hook.status !== 'not-on-disk') parts.push(`${hook.name}: ${hook.text}`);
    }
    // Most applications use one driver; the others share one entry.
    if (missing[0]) parts.push(`${missing.map((h) => h.name).join(', ')}: ${missing[0].text}`);
  }
  const idle = blocksNothing(mode, rulesInUse(hooks, runtime.config));
  const notes = idle ? [...warnings, idle] : warnings;
  return [`[pengesa] ${parts.join(' · ')}`, ...notes.map((w) => `[pengesa] ${w}`)].join('\n');
}
