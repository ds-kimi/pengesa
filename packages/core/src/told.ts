import type { ResolvedConfig } from './config/types.ts';
import { actionFor } from './rules/decision.ts';
import type { Rule } from './rules/rule.ts';
import { sharedState } from './state.ts';
import { VERSION } from './version.ts';
import { web } from './web.ts';

const TOLD = 'startup.told';

/** The texts of `warnings` that this process has not printed yet, now taken as printed. */
export function notTold(warnings: readonly string[]): string[] {
  const { slots } = sharedState(VERSION);
  const told = (slots.get(TOLD) ?? new Set()) as Set<string>;
  slots.set(TOLD, told);
  const news = warnings.filter((text) => !told.has(text));
  for (const text of news) told.add(text);
  return news;
}

/** The warning for mode `block` where every request rule is left to report, or undefined. */
function requestRulesIdle(config: ResolvedConfig, rules: readonly Rule[]): string | undefined {
  // `ua.deny` is a list to fill in, and blocks nothing while it is empty.
  const asked = rules.filter(({ id }) => id !== 'ua.deny');
  if (config.mode !== 'block' || !asked.length) return undefined;
  if (asked.some(({ id, level }) => actionFor(config, id, level).action === 'block'))
    return undefined;
  return "mode block, but no request rule blocks: they only report until each is set to 'block' by name in rules, such as 'probe.dotenv'. The mode alone turns on rate limits, deny lists and cross-site checks. Queries, commands and files are not checked here";
}

/**
 * Prints the warnings of a guard that has no startup line and no `doctor`: on
 * Edge, and in front of a Fetch server. Where `install()` ran in this process
 * it has said its part already, sink rules included.
 */
export function tellWarnings(config: ResolvedConfig, rules: readonly Rule[]): void {
  try {
    const installed = sharedState(VERSION).hooks.size > 0;
    const idle = installed ? undefined : requestRulesIdle(config, rules);
    for (const text of notTold([...config.warnings, ...(idle ? [idle] : [])]))
      web.console.error(`[pengesa] ${text}`);
  } catch {
    // Nothing to protect here: the guard works the same without the message.
  }
}
