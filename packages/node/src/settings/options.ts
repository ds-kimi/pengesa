import { missingDetectors, type ResolvedConfig } from '@pengesa/core';
import type { InstallOptions } from '../install.ts';

const OPTIONS: ReadonlySet<string> = new Set([
  ...['rules', 'detectors', 'store', 'sinks', 'env', 'now', 'countsFailures', 'onError'],
  ...['root', 'log', 'hooks', 'blockResponse', 'status'],
  // Read by the entries of Edge, to which an application may pass the same object.
  ...['clientIp', 'versions'],
]);

type Hooks = NonNullable<InstallOptions['hooks']>;

/** The rules that are never asked when a hook is turned off. */
const NEEDS: Readonly<Partial<Record<keyof Hooks, string>>> = {
  childProcess: 'shell.sink',
  outbound: 'ssrf.sink',
  fs: 'path.sink',
  code: 'code.sink',
};

/**
 * Warnings for the second argument of `install()`: a name nothing reads, such
 * as `detector`, and a hook turned off under a rule that is set to block.
 */
function optionWarnings(
  options: InstallOptions,
  { rules }: Pick<ResolvedConfig, 'rules'>,
): string[] {
  const unknown = Object.keys(options)
    .filter((key) => !OPTIONS.has(key))
    .map((key) => `unknown option "${key}" in the second argument: it is ignored`);
  const deaf = Object.entries(NEEDS)
    .filter(([hook, id]) => options.hooks?.[hook as keyof Hooks] === false && rules[id] === 'block')
    .map(
      ([hook, id]) =>
        `rules["${id}"] is set to 'block', but hooks.${hook} is false: it is never asked and blocks nothing`,
    );
  return [...unknown, ...deaf];
}

/** The configuration, with what only `install()` can see added to its warnings. */
export function withWarnings(config: ResolvedConfig, options: InstallOptions): ResolvedConfig {
  const missing = missingDetectors(config, options.detectors ?? []);
  return {
    ...config,
    warnings: [...config.warnings, ...missing, ...optionWarnings(options, config)],
  };
}
