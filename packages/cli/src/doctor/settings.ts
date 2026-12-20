import { allowIpWarnings, restrictIpWarnings } from '@pengesa/core';
import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../output.ts';

function modeLine(snapshot: StatusSnapshot): Line {
  if (snapshot.forcedByEnv)
    return {
      level: 'warn',
      text: `mode ${snapshot.mode}, forced by PENGESA_MODE: nothing blocks.`,
    };
  if (snapshot.mode === 'off') return { level: 'warn', text: 'mode off: pengesa does nothing.' };
  if (snapshot.mode === 'monitor')
    return {
      level: 'note',
      text: "mode monitor: attacks are reported, none blocked. Switch to 'block' after a replay.",
    };
  return { level: 'ok', text: 'mode block' };
}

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

/** Mode, client address, allow and restrict entries and rate-limit store, as the running app has them. */
export function settingLines(snapshot: StatusSnapshot): Line[] {
  const { config, trustProxy } = snapshot;
  const allow = [
    ...allowIpWarnings(config.allow ?? [], trustProxy),
    ...restrictIpWarnings(config.restrict ?? [], trustProxy),
  ].map((text): Line => ({ level: 'warn', text }));
  return [modeLine(snapshot), trustLine(snapshot), ...allow, storeLine(snapshot)].filter(
    (line): line is Line => line !== undefined,
  );
}
