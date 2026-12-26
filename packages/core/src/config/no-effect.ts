import { halfSetWarnings } from './network/idle.ts';
import { settingKeyWarnings } from './network/keys.ts';
import { ipWarnings } from './network/restrict.ts';
import type { ResolvedConfig } from './types.ts';

type Settled = Pick<
  ResolvedConfig,
  'rules' | 'allow' | 'rateLimits' | 'restrict' | 'denyIps' | 'denyUsers' | 'denyUserAgents'
>;

/** Rules that compare with a list of the configuration, and the name of that list. */
const LISTS = {
  'ip.deny': ['deny.ips', 'denyIps'],
  'ip.restrict': ['restrict', 'restrict'],
  'user.deny': ['deny.users', 'denyUsers'],
  'ua.deny': ['deny.userAgents', 'denyUserAgents'],
} as const;

function emptyListWarnings(config: Settled): string[] {
  return Object.entries(LISTS)
    .filter(([id, [, key]]) => config.rules[id] === 'block' && !config[key].length)
    .map(
      ([id, [name]]) =>
        `rules["${id}"] is set to 'block', but ${name} is empty: nobody is refused.`,
    );
}

function limitWarnings({ rateLimits }: Settled): string[] {
  return rateLimits.flatMap(({ methods, windowMs }, i) => [
    ...(methods?.length === 0
      ? [
          `rateLimits[${i}].methods is an empty list: no request is counted. Leave it out for every method.`,
        ]
      : []),
    // Other libraries take seconds here.
    ...(windowMs < 1000
      ? [
          `rateLimits[${i}].window is ${windowMs} milliseconds: hardly any client reaches a limit in that time. Write a duration, such as '1m'.`,
        ]
      : []),
  ]);
}

/** Warnings for settings that are valid and change nothing. */
function noEffectWarnings(config: Settled): string[] {
  const allow = config.allow.flatMap(({ rules }, i) =>
    rules?.length === 0 ? [`allow[${i}].rules is an empty list: the entry skips nothing.`] : [],
  );
  return [...emptyListWarnings(config), ...limitWarnings(config), ...allow];
}

/** Everything to tell about a configuration that is valid. */
export function warningsOf(
  raw: Record<string, unknown>,
  config: Settled & Parameters<typeof ipWarnings>[0] & Parameters<typeof halfSetWarnings>[0],
): string[] {
  return [
    ...ipWarnings(config),
    ...settingKeyWarnings(raw),
    ...halfSetWarnings(config),
    ...noEffectWarnings(config),
  ];
}
