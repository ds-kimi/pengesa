import { SETTINGS_FILE } from '../../settings.ts';
import { namesOf, type Spot } from '../blind.ts';
import type { App, Module } from '../modules/load.ts';
import type { Step } from '../read/chains.ts';
import type { ForgeMap, MapWay } from '../types.ts';

/**
 * The entry of `checks` in `pengesa/forge.json` that the step at `i` calls.
 * The first name of a chain also counts as what the import calls it:
 * `import { demand as need }`.
 */
export function namedAt(
  { checks }: App,
  module: Module,
  names: readonly Step[],
  i: number,
): string | undefined {
  const isStep = (name: string | undefined, at: number) =>
    name === names[at]?.name ||
    (at === 0 && name === module.imports.get(names[0]?.name ?? '')?.name);
  return checks.find((entry) => {
    const parts = entry.split('.');
    const from = i + 1 - parts.length;
    return from >= 0 && parts.every((part, k) => isStep(part, from + k));
  });
}

/** Each check the app named, with how many ways in go through it. */
export function usesOf(
  { checks }: App,
  ways: readonly MapWay[],
  proxies: ForgeMap['proxies'],
): NonNullable<ForgeMap['named']> {
  return checks.map((name) => {
    const through = ways.filter((way) => way.checks.includes(name)).length;
    const inProxy = proxies.some((proxy) => proxy.checks.includes(name));
    return { name, ways: through, ...(inProxy && { proxy: true as const }) };
  });
}

/** A name that leads nowhere is misspelled, or the check is gone from the code. */
export function uncalled(named: NonNullable<ForgeMap['named']>): Spot[] {
  const lost = named.filter(({ ways, proxy }) => !ways && !proxy).map(({ name }) => name);
  if (!lost.length) return [];
  const line = `Checks named in ${SETTINGS_FILE} that no way in calls`;
  return [{ line: `${line}: ${namesOf(lost)}.`, unnamed: `${line}.` }];
}
