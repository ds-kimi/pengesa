import type { PengesaConfig } from '@pengesa/core';
import type { InstallOptions } from './install.ts';
import { type Runtime, state } from './runtime/runtime.ts';

const GIVEN = 'node.install.given';
const WARNED = 'node.install.warned';

/** Remembers the configuration of the installation, to compare a later one with. */
export function keepGiven(config: PengesaConfig): void {
  state().slots.set(GIVEN, config);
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
  options: Pick<InstallOptions, 'detectors'>,
): Runtime {
  try {
    const slots = state().slots;
    const ignored = ignoredKeys(runtime, config);
    if (options.detectors?.length && !runtime.detectors) ignored.push('detectors');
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
