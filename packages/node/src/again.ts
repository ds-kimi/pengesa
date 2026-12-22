import type { PengesaConfig } from '@pengesa/core';
import type { InstallOptions } from './install.ts';
import { type Runtime, state } from './runtime/runtime.ts';

const GIVEN = 'node.install.given';
const OPTIONS = 'node.install.options';
const WARNED = 'node.install.warned';

// Options that a later call cannot change, and that are lost without a word.
const KEPT = ['sinks', 'store', 'blockResponse', 'hooks'] as const;

/** Remembers what the installation was given, to compare a later one with. */
export function keepGiven(config: PengesaConfig, options: InstallOptions): void {
  state().slots.set(GIVEN, config);
  state().slots.set(OPTIONS, options);
}

const givenOptions = () => state().slots.get(OPTIONS) as InstallOptions | undefined;

/**
 * Gives the request rules of an adapter to an installation that has none.
 * The file `init` writes calls `install()`, which knows no framework, and the
 * guides have the adapter mounted as well: without this the first call won,
 * and no scan and no known exploit was reported. `rules: []` is a choice, kept.
 */
export function addRequestRules(
  runtime: Runtime,
  options: InstallOptions,
  build: (config: PengesaConfig, options: InstallOptions) => Runtime,
): void {
  const first = givenOptions();
  if (!options.rules?.length || !first || first.rules !== undefined) return;
  try {
    const given = state().slots.get(GIVEN) as PengesaConfig;
    const all = { ...first, rules: options.rules };
    const { engine, requestRules, inspectsRequests } = build(given, all);
    // Hooks read these from the shared runtime at each request.
    Object.assign(runtime, { engine, requestRules, inspectsRequests });
    state().slots.set(OPTIONS, all);
  } catch (error) {
    runtime.onError(error);
  }
}

/** The settings of `config` that are not the ones in use. */
function ignoredKeys(runtime: Runtime, config: PengesaConfig): string[] {
  const given = (state().slots.get(GIVEN) ?? {}) as Record<string, unknown>;
  return Object.entries(config).flatMap(([key, value]) => {
    if (value === undefined) return [];
    // The environment decides the mode whatever either call says.
    if (key === 'mode' && runtime.config.forcedByEnv) return [];
    const used = key === 'mode' ? runtime.config.mode : given[key];
    return JSON.stringify(used) === JSON.stringify(value) ? [] : [key];
  });
}

/**
 * Reports, once per process, that a second `install()` asks for something
 * the first did not. The first one stands, so an application that is
 * started with `--import` and then asks for `mode: 'block'` in its code
 * would go on in monitor without a word. Returns the runtime in use.
 */
export function warnDifferent(
  runtime: Runtime,
  config: PengesaConfig,
  options: InstallOptions,
): Runtime {
  try {
    const slots = state().slots;
    const ignored = ignoredKeys(runtime, config);
    const first = givenOptions();
    const known = new Set(first?.detectors?.map(({ id }) => id));
    if (options.detectors?.some(({ id }) => !known.has(id))) ignored.push('detectors');
    if (first) ignored.push(...KEPT.filter((key) => options[key] && first[key] === undefined));
    if (!ignored.length || slots.has(WARNED)) return runtime;
    slots.set(WARNED, true);
    const text =
      `pengesa is already installed in this process, and the first installation stays: ` +
      `${ignored.join(', ')} of the second one is not used. Give both the same configuration.`;
    runtime.onError(new Error(text));
  } catch (error) {
    runtime.onError(error);
  }
  return runtime;
}
