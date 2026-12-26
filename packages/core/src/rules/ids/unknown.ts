import type { ResolvedConfig } from '../../config/types.ts';
import type { Rule } from '../rule.ts';
import { RULE_IDS } from './known.ts';
import { nearest } from './nearest.ts';

function meant(id: string, own: readonly string[]): string {
  const close = nearest(id, [...RULE_IDS, ...own]);
  return close ? ` Did you mean "${close}"?` : '';
}

/**
 * Warnings for ids in `rules` and `allow[].rules` that no rule has: with
 * `'shel.sink': 'block'` nothing blocks a command, and nothing else says so.
 * Not refused, so that an upgrade never stops an application from starting.
 * The ids of detectors are left to `missingDetectors`: only Node runs them all.
 */
export function unknownIds(
  config: Pick<ResolvedConfig, 'rules' | 'allow'>,
  loaded: readonly Rule[],
): string[] {
  const own = loaded.map(({ id }) => id);
  const isUnknown = (id: string) =>
    !id.startsWith('app.') && !RULE_IDS.has(id) && !own.includes(id);
  const set = Object.entries(config.rules)
    .filter(([id]) => isUnknown(id))
    .map(
      ([id, to]) => `rules["${id}"] is set to '${to}', but no rule has that id.${meant(id, own)}`,
    );
  const allowed = config.allow.flatMap((entry, i) =>
    (entry.rules ?? [])
      .filter(isUnknown)
      .map((id) => `allow[${i}] skips "${id}", but no rule has that id.${meant(id, own)}`),
  );
  return [...set, ...allowed];
}

/** Warnings for detectors that `rules` switches on, or `allow` skips, and that were not passed at startup. */
export function missingDetectors(
  { rules, allow = [] }: Pick<ResolvedConfig, 'rules'> & Partial<Pick<ResolvedConfig, 'allow'>>,
  detectors: readonly { id: string }[],
): string[] {
  const ids = detectors.map(({ id }) => id);
  const isMissing = (id: string) => id.startsWith('app.') && !ids.includes(id);
  const set = Object.entries(rules)
    .filter(([id, to]) => to !== 'off' && isMissing(id))
    .map(([id, to]) => {
      const close = nearest(id, ids);
      const hint = close
        ? ` Did you mean "${close}"?`
        : ' Pass it in `detectors`, in the second argument.';
      return `rules["${id}"] is set to '${to}', but no detector with that id was passed, so it does not run.${hint}`;
    });
  const skipped = allow.flatMap((entry, i) =>
    (entry.rules ?? [])
      .filter((id) => isMissing(id) && rules[id] !== 'off')
      .map((id) => `allow[${i}] skips "${id}", but no detector with that id was passed.`),
  );
  return [...set, ...skipped];
}
