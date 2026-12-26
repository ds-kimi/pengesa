import { missingDetectors, type ResolvedConfig } from '@pengesa/core';
import type { InstallOptions } from '../install.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { earlyWarnings } from './early.ts';

const OPTIONS: ReadonlySet<string> = new Set([
  ...['rules', 'detectors', 'store', 'sinks', 'env', 'now', 'countsFailures', 'onError'],
  ...['root', 'log', 'hooks', 'blockResponse', 'status'],
  // Read by the entries of Edge, to which an application may pass the same object.
  ...['clientIp', 'versions'],
]);

type Hooks = NonNullable<InstallOptions['hooks']>;

const HOOKS: ReadonlySet<string> = new Set([
  'dispatch',
  'childProcess',
  'outbound',
  'fs',
  'code',
  'eval',
]);

/** The rules that are never asked when a hook is turned off. */
const NEEDS: Readonly<Partial<Record<keyof Hooks, string>>> = {
  childProcess: 'shell.sink',
  outbound: 'ssrf.sink',
  fs: 'path.sink',
  code: 'code.sink',
};

/** Warnings for a list that nothing is compared with, since the hook that would ask is off. */
function listWarnings(
  { hooks }: InstallOptions,
  { commandsAllow, outboundAllow }: ResolvedConfig,
): string[] {
  const text = (list: string, hook: string) =>
    `${list} is set, but hooks.${hook} is false: nothing is compared with it`;
  return [
    ...(commandsAllow && hooks?.childProcess === false
      ? [text('commands.allow', 'childProcess')]
      : []),
    ...(outboundAllow && hooks?.outbound === false ? [text('outbound.allow', 'outbound')] : []),
  ];
}

/**
 * Warnings for the second argument of `install()`: a name nothing reads, such
 * as `detector` or `hooks.http`, and a hook turned off under a rule that is set to block.
 */
function optionWarnings(
  options: InstallOptions,
  { rules }: Pick<ResolvedConfig, 'rules'>,
): string[] {
  const unknown = Object.keys(options)
    .filter((key) => !OPTIONS.has(key))
    .map((key) => `unknown option "${key}" in the second argument: it is ignored`);
  const strange = Object.keys(options.hooks ?? {})
    .filter((key) => !HOOKS.has(key))
    .map((key) => `unknown hook "hooks.${key}": it is ignored`);
  const deaf = Object.entries(NEEDS)
    .filter(([hook, id]) => options.hooks?.[hook as keyof Hooks] === false && rules[id] === 'block')
    .map(
      ([hook, id]) =>
        `rules["${id}"] is set to 'block', but hooks.${hook} is false: it is never asked and blocks nothing`,
    );
  return [...unknown, ...strange, ...deaf];
}

/** Asked once, before the hooks. A file that cannot be read says nothing. */
function early(options: InstallOptions, { mode, commandsAllow }: ResolvedConfig): string[] {
  if (mode === 'off' || getRuntime()) return [];
  try {
    return earlyWarnings(options.root ?? process.cwd(), commandsAllow !== undefined);
  } catch {
    return [];
  }
}

/** The configuration, with what only `install()` can see added to its warnings. */
export function withWarnings(config: ResolvedConfig, options: InstallOptions): ResolvedConfig {
  const missing = missingDetectors(config, options.detectors ?? []);
  return {
    ...config,
    warnings: [
      ...config.warnings,
      ...missing,
      ...optionWarnings(options, config),
      ...listWarnings(options, config),
      ...early(options, config),
    ],
  };
}
