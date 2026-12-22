import type { ResolvedConfig } from '../config/types.ts';
import { isSkipped, type Skips } from '../rules/allow.ts';
import type { Finding } from '../rules/decision.ts';
import { toFinding } from '../rules/evaluate.ts';
import { ENGINE_RULES } from '../rules/rule.ts';
import type { HoldTracker } from './holds.ts';

export interface HoldChecks {
  config: ResolvedConfig;
  holds: HoldTracker;
  now(): number;
}

/** How the runtime holds a client, on the engine. */
export interface HoldControls {
  /** Refuses `client` for `ms` under `judge.hold`, in this instance only. */
  hold(client: string, ms: number): void;
  /** True while `client` is held, whether or not the rule blocks. */
  held(client: string): boolean;
}

export function holdControls({ holds, now }: HoldChecks): HoldControls {
  return {
    hold: (client, ms) => holds.hold(client, now() + ms),
    held: (client) => holds.held(client, now()),
  };
}

/** A refusal for a client a reviewer had held, only when the rule blocks. */
export function holdFinding(
  checks: HoldChecks,
  ip: string | undefined,
  skips: Skips,
): Finding | undefined {
  if (ip === undefined || !checks.holds.held(ip, checks.now())) return undefined;
  if (isSkipped(skips, ENGINE_RULES.hold.id)) return undefined;
  const finding = toFinding(checks.config, ENGINE_RULES.hold, {
    reason: 'client is held after a review of its earlier requests',
    value: ip,
  });
  // The hold itself was reported once; one more event per request says nothing new.
  return finding?.action === 'block' ? finding : undefined;
}
