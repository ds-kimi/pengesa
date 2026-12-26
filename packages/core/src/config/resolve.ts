import { readCommands } from '../commands/allow.ts';
import { PengesaError } from '../errors.ts';
import { readOutbound } from '../outbound/hosts.ts';
import { readTenant } from '../tenant/config.ts';
import { readWaves } from '../waves/config.ts';
import { applyEnvMode, type Env } from './env.ts';
import { halfSetWarnings } from './network/idle.ts';
import { settingKeyWarnings } from './network/keys.ts';
import { readAllow, readDeny, readTrustProxy } from './network/lists.ts';
import { ipWarnings, readRestrict } from './network/restrict.ts';
import { unknownKeys } from './network/unknown.ts';
import { noEffectWarnings } from './no-effect.ts';
import { readRateLimits } from './ratelimits.ts';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_TIME_BUDGET_MS,
  MODES,
  type Mode,
  type PengesaConfig,
  type ResolvedConfig,
  type RuleSetting,
} from './types.ts';
import { isObject, show, stringsOf } from './values.ts';

function readMode(raw: unknown, problems: string[]): Mode {
  if (raw === undefined) return 'monitor';
  if (typeof raw === 'string' && MODES.includes(raw)) return raw as Mode;
  problems.push(`mode must be "off", "monitor" or "block" (got ${show(raw)})`);
  return 'monitor';
}

function readRules(raw: unknown, problems: string[]): Record<string, RuleSetting> {
  const rules: Record<string, RuleSetting> = {};
  if (raw === undefined) return rules;
  if (!isObject(raw)) {
    problems.push('rules must be an object of rule id to "off", "monitor" or "block"');
    return rules;
  }
  for (const [id, setting] of Object.entries(raw)) {
    if (typeof setting === 'string' && MODES.includes(setting)) rules[id] = setting as RuleSetting;
    else problems.push(`rules["${id}"] must be "off", "monitor" or "block" (got ${show(setting)})`);
  }
  return rules;
}

function readMaxBody(raw: unknown, problems: string[]): number {
  if (raw === undefined) return DEFAULT_MAX_BODY_BYTES;
  if (!isObject(raw)) {
    problems.push('body must be an object like { maxBytes: 1048576 }');
    return DEFAULT_MAX_BODY_BYTES;
  }
  const n = raw.maxBytes;
  if (n === undefined) return DEFAULT_MAX_BODY_BYTES;
  if (typeof n === 'number' && Number.isInteger(n) && n >= 0) return n;
  problems.push(`body.maxBytes must be a whole number of bytes (got ${show(n)})`);
  return DEFAULT_MAX_BODY_BYTES;
}

function readTimeBudget(raw: unknown, problems: string[]): number {
  if (raw === undefined) return DEFAULT_TIME_BUDGET_MS;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  problems.push(`timeBudgetMs must be a positive number (got ${show(raw)})`);
  return DEFAULT_TIME_BUDGET_MS;
}

/**
 * Validates the user config, applies defaults and the `PENGESA_MODE` kill
 * switch (see `applyEnvMode`). Throws one `PENGESA_CONFIG` error listing every
 * problem. Problems with `deny.users` and `deny.userAgents` are reported by
 * `readDeny`.
 */
export function resolveConfig(input: PengesaConfig = {}, env?: Env): ResolvedConfig {
  const raw: unknown = input;
  if (!isObject(raw)) throw new PengesaError('PENGESA_CONFIG', 'pengesa config must be an object');
  const problems = unknownKeys(raw);
  const mode = readMode(raw.mode, problems);
  const config = {
    rules: readRules(raw.rules, problems),
    allow: readAllow(raw.allow, problems),
    denyIps: readDeny(raw.deny, problems),
    denyUsers: stringsOf(isObject(raw.deny) ? raw.deny.users : undefined),
    denyUserAgents: stringsOf(isObject(raw.deny) ? raw.deny.userAgents : undefined),
    restrict: readRestrict(raw.restrict, problems),
    trustProxy: readTrustProxy(raw.trustProxy, problems),
    rateLimits: readRateLimits(raw.rateLimits, problems),
    maxBodyBytes: readMaxBody(raw.body, problems),
    timeBudgetMs: readTimeBudget(raw.timeBudgetMs, problems),
    waveBlockMs: readWaves(raw.waves, problems),
    outboundAllow: readOutbound(raw.outbound, problems),
    commandsAllow: readCommands(raw.commands, problems),
    tenant: readTenant(raw.tenant, problems),
  };
  if (problems.length) {
    throw new PengesaError(
      'PENGESA_CONFIG',
      `Invalid pengesa config:\n  - ${problems.join('\n  - ')}`,
    );
  }
  const warnings = [
    ...ipWarnings(config),
    ...settingKeyWarnings(raw),
    ...halfSetWarnings(config),
    ...noEffectWarnings(config),
  ];
  return { ...applyEnvMode(mode, env, warnings), ...config, warnings };
}
