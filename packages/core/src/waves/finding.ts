import type { ResolvedConfig } from '../config/types.ts';
import { clientKey } from '../ratelimit/key.ts';
import type { Skips } from '../rules/allow.ts';
import { isSkipped } from '../rules/allow.ts';
import type { Finding } from '../rules/decision.ts';
import { toFinding } from '../rules/evaluate.ts';
import { ENGINE_RULES } from '../rules/rule.ts';
import { WAVE_PATHS, WAVE_WINDOW_MS, type WaveTracker } from './tracker.ts';

export interface WaveChecks {
  config: ResolvedConfig;
  waves: WaveTracker;
  now(): number;
}

/** A refusal for an address still blocked for an earlier wave, only when it blocks. */
export function waveBlockFinding(
  checks: WaveChecks,
  ip: string | undefined,
  skips: Skips,
): Finding | undefined {
  if (ip === undefined || checks.config.waveBlockMs <= 0) return undefined;
  if (isSkipped(skips, ENGINE_RULES.wave.id) || !checks.waves.blocked(clientKey(ip), checks.now()))
    return undefined;
  const finding = toFinding(checks.config, ENGINE_RULES.wave, {
    reason: 'client address ran an attack wave and is refused for a while',
    value: ip,
  });
  // Flagging every later request of the address would bring back the noise
  // the wave summary exists to remove.
  return finding?.action === 'block' ? finding : undefined;
}

/**
 * Feeds the probe findings of a request to the tracker; a `wave.scan`
 * finding the one time the address crosses the threshold.
 */
export function waveFinding(
  checks: WaveChecks,
  ip: string | undefined,
  path: string,
  findings: readonly Finding[],
  skips: Skips,
): Finding | undefined {
  if (ip === undefined || isSkipped(skips, ENGINE_RULES.wave.id)) return undefined;
  const probes = findings.filter((f) => f.ruleId.startsWith('probe.')).map((f) => f.ruleId);
  if (!probes.length) return undefined;
  const wave = checks.waves.record(
    clientKey(ip),
    path,
    probes,
    checks.now(),
    checks.config.waveBlockMs,
  );
  if (!wave) return undefined;
  return toFinding(checks.config, ENGINE_RULES.wave, {
    reason: `attack wave: ${WAVE_PATHS} probe paths within ${WAVE_WINDOW_MS / 1000} s (${wave.rules.join(', ')})`,
    key: 'paths',
    value: wave.paths.join(' '),
  });
}
