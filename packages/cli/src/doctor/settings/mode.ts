import {
  blocksNothing,
  type RuleInUse,
  rulesInUse,
  type StatusSnapshot,
} from '@pengesa/node/internal';
import type { Line } from '../../output.ts';

const named = (rules: readonly RuleInUse[]): string =>
  rules.map(({ id, hooks }) => `${id} (${hooks.join(', ')})`).join(', ');

/** The entry of the configuration that makes these rules block, to paste. */
function toPaste(rules: readonly RuleInUse[]): string {
  return `rules: { ${rules.map(({ id }) => `'${id}': 'block'`).join(', ')} }`;
}

/** What each detection rule of the hooks in place does under mode `block`. */
function blockLines(rules: readonly RuleInUse[]): Line[] {
  const of = (action: RuleInUse['action']) => rules.filter((rule) => rule.action === action);
  const [blocking, reporting, off] = [of('block'), of('flag'), of('off')];
  const idle = blocksNothing('block', rules);
  const lines: Line[] = [];
  if (idle) {
    const paste = reporting.length ? `\nOnce their reports look right: ${toPaste(reporting)}` : '';
    lines.push({ level: 'warn', text: `${idle}.${paste}` });
  } else {
    const verb = blocking.length === 1 ? 'blocks' : 'block';
    lines.push({
      level: 'ok',
      text: blocking.length ? `mode block: ${named(blocking)} ${verb}` : 'mode block',
    });
    if (reporting.length)
      lines.push({
        level: 'note',
        text: `only reported: ${named(reporting)}. To block them too, add to rules: ${toPaste(reporting)}`,
      });
  }
  if (off.length) lines.push({ level: 'note', text: `switched off: ${named(off)}` });
  return lines;
}

/** The mode, and what it means for each detection rule: the mode alone turns none of them on. */
export function modeLines(snapshot: StatusSnapshot): Line[] {
  const { mode, forcedByEnv, config, hooks } = snapshot;
  if (forcedByEnv)
    return [{ level: 'warn', text: `mode ${mode}, forced by PENGESA_MODE: nothing blocks.` }];
  if (mode === 'off') return [{ level: 'warn', text: 'mode off: pengesa does nothing.' }];
  const rules = rulesInUse(hooks, { mode, forcedByEnv, rules: config.rules ?? {} });
  if (mode === 'block') return blockLines(rules);
  // The setting of one rule wins over the mode.
  const blocking = rules.filter(({ action }) => action === 'block');
  const reporting = rules.filter(({ action }) => action === 'flag');
  const now = blocking.length
    ? `mode monitor, but ${named(blocking)} ${blocking.length === 1 ? 'blocks' : 'block'}: a rule set to 'block' wins over the mode.`
    : 'mode monitor: attacks are reported, none blocked.';
  const next = reporting.length
    ? `\nTo block, after a replay: mode: 'block', ${toPaste(reporting)}`
    : '';
  return [{ level: 'note', text: `${now}${next}` }];
}
