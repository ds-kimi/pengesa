import { allowIpWarnings, restrictIpWarnings } from '@pengesa/core';
import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../output.ts';
import { modeLines } from './mode.ts';

/**
 * `trustProxy` against the traffic the app has seen (D6). Off behind a
 * proxy, every client shares the proxy's address; `true` lets any client
 * that reaches the app directly choose its own address.
 */
function trustLine(snapshot: StatusSnapshot): Line | undefined {
  const { trustProxy, requests } = snapshot;
  if (trustProxy === true)
    return {
      level: 'warn',
      text: 'trustProxy: true trusts every X-Forwarded-For hop. Give the number of proxies or their addresses instead.',
    };
  if (trustProxy === false && requests.forwarded > 0)
    return {
      level: 'warn',
      text: `${requests.forwarded} of ${requests.seen} requests came with X-Forwarded-For but trustProxy is off: behind a proxy, rate limits and IP rules see the proxy's address. Set trustProxy to the number of proxies.`,
    };
  if (trustProxy !== false && requests.seen > 0 && requests.forwarded === 0)
    return {
      level: 'note',
      text: `trustProxy is set but none of ${requests.seen} requests came through a proxy.`,
    };
  return undefined;
}

function storeLine(snapshot: StatusSnapshot): Line | undefined {
  if (!snapshot.rateLimits) return undefined;
  if (snapshot.store !== 'memory')
    return { level: 'ok', text: `rate limits: ${snapshot.rateLimits}, store ${snapshot.store}` };
  return {
    level: 'note',
    text: `rate limits: ${snapshot.rateLimits}, memory store: counts are per instance; on serverless or several instances, use a shared store.`,
  };
}

/** Requests that ran out of `timeBudgetMs`: no event says so when nothing was found. */
function cutLine({ requests, config }: StatusSnapshot): Line | undefined {
  const { cut = 0, seen } = requests;
  if (!cut) return undefined;
  const most = cut * 2 > seen;
  return {
    level: most ? 'warn' : 'note',
    text: `in ${cut} of ${seen} requests the request rules ran out of time (timeBudgetMs, ${config.timeBudgetMs ?? 20} ms) and the last of them did not look. ${most ? 'Give them more, or find out what keeps the machine busy.' : 'A busy machine does this now and then.'} Lists, rate limits and the checks on queries, commands and files are not concerned.`,
  };
}

/** Mode, client address, allow and restrict entries and rate-limit store, as the running app has them. */
export function settingLines(snapshot: StatusSnapshot): Line[] {
  const { config, trustProxy } = snapshot;
  // An app on an older release keeps no warnings in its status.
  const said = snapshot.warnings ?? [
    ...allowIpWarnings(config.allow ?? [], trustProxy),
    ...restrictIpWarnings(config.restrict ?? [], trustProxy),
  ];
  const warnings = said.map((text): Line => ({ level: 'warn', text }));
  return [
    ...modeLines(snapshot),
    trustLine(snapshot),
    ...warnings,
    storeLine(snapshot),
    cutLine(snapshot),
  ].filter((line): line is Line => line !== undefined);
}
