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
  return "mode block, but no request rule blocks: they only report until each is set to 'block' by name in rules, such as 'probe.dotenv'. The mode alone turns on rate limits, deny lists and the cross-site check of guardAction and guardRoute (Next.js). Queries, commands and files are not checked here";
}

/** The warning for settings that only the hooks of Node apply, or undefined. */
function nodeOnly({
  rules,
  tenant,
  commandsAllow,
  denyUsers,
  rateLimits,
}: ResolvedConfig): string | undefined {
  // `ssrf.sink` works here too, in the `fetch` this entry gives.
  const sinks = Object.keys(rules).filter(
    (id) => id.endsWith('.sink') && id !== 'ssrf.sink' && rules[id] === 'block',
  );
  const idle = [
    ...sinks,
    ...(tenant ? ['tenant'] : []),
    ...(commandsAllow ? ['commands.allow'] : []),
    ...(denyUsers.length ? ['deny.users'] : []),
    ...(rateLimits.some(({ key }) => key === 'user') ? ["rateLimits with key 'user'"] : []),
  ];
  if (!idle.length) return undefined;
  return `${idle.join(', ')}: not applied here. This entry looks at requests only; these need pengesa loaded in a Node server`;
}

/**
 * Prints the warnings of a guard that has no startup line and no `doctor`: on
 * Edge, and in front of a Fetch server. Where `install()` ran in this process
 * it has said its part already, sink rules included.
 */
export function tellWarnings(config: ResolvedConfig, rules: readonly Rule[]): void {
  try {
    const installed = sharedState(VERSION).hooks.size > 0;
    const idle = installed ? [] : [requestRulesIdle(config, rules), nodeOnly(config)];
    const said = idle.filter((text) => text !== undefined);
    for (const text of notTold([...config.warnings, ...said]))
      web.console.error(`[pengesa] ${text}`);
  } catch {
    // Nothing to protect here: the guard works the same without the message.
  }
}
