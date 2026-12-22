import type { PengesaConfig } from 'pengesa/next';

/** Mode and rules come from the environment, so staging can be stricter than production. */
export function securityConfig(): PengesaConfig {
  return {
    mode: process.env.GUARD_MODE === 'block' ? 'block' : 'monitor',
    rules: JSON.parse(process.env.PENGESA_RULES ?? '{}'),
    trustProxy: 1,
  };
}
