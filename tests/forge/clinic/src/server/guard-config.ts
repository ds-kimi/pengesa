import type { PengesaConfig } from 'pengesa/next';

/** Mode and rules come from the environment of each deployment. */
export function guardConfig(): PengesaConfig {
  return {
    mode: process.env.GUARD_MODE === 'block' ? 'block' : 'monitor',
    rules: JSON.parse(process.env.PENGESA_RULES ?? '{}'),
    trustProxy: 1,
  };
}
