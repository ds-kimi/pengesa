import type { Mode, ResolvedConfig } from '../config/types.ts';
import type { ValueSource } from '../request/body/types.ts';
import type { RateLimitRetry } from './answer/limited.ts';
import type { Level } from './rule.ts';

export type Action = 'allow' | 'flag' | 'block';

/** One rule that matched, and what the engine does about it. */
export interface Finding {
  ruleId: string;
  level: Level;
  action: 'flag' | 'block';
  /** True when this finding would block if its rule were in block mode. */
  wouldBlock: boolean;
  reason: string;
  source?: ValueSource | undefined;
  key?: string | undefined;
  value?: string | undefined;
  /** The line of the application that made the call: `lib/search.ts:14`. */
  at?: string | undefined;
  /** The lines that led to it, nearest first. */
  via?: readonly string[] | undefined;
  /** Set by a rate limit: when the client may come back. */
  retry?: RateLimitRetry | undefined;
}

export interface Decision {
  /** `block`: stop the request. `flag`: let it through and report. */
  action: Action;
  findings: Finding[];
  /** The finding that decided a block. */
  blockedBy?: Finding | undefined;
  /** Client address as resolved for this request, if known. */
  ip?: string | undefined;
  /** User id set with `setUser`, when known. */
  user?: string | undefined;
  /** True when the time budget ran out and some rules were skipped. */
  timedOut?: boolean | undefined;
  /** Rules that threw; they were skipped and the rest still ran. */
  ruleErrors?: string[] | undefined;
  /** Set when an internal error made the engine allow the request (fail open). */
  error?: string | undefined;
}

export const ALLOW: Readonly<Decision> = Object.freeze({
  action: 'allow',
  findings: [],
}) as Decision;

/**
 * What a match of `ruleId` leads to. The per-rule setting wins over the mode.
 * `stable` rules block in block mode; `preview` rules only flag unless the
 * user set that rule to `block` themselves. Under the `PENGESA_MODE` kill
 * switch nothing blocks.
 */
export function actionFor(
  config: Pick<ResolvedConfig, 'mode' | 'rules' | 'forcedByEnv'>,
  ruleId: string,
  level: Level,
): { action: 'off' | 'flag' | 'block'; wouldBlock: boolean } {
  if (config.mode === 'off') return { action: 'off', wouldBlock: false };
  const setting = config.rules[ruleId];
  if (setting === 'off') return { action: 'off', wouldBlock: false };
  const wouldBlock = level === 'stable' || setting === 'block';
  const effective: Mode = config.forcedByEnv ? 'monitor' : (setting ?? config.mode);
  const blocks = effective === 'block' && (level === 'stable' || setting === 'block');
  return { action: blocks ? 'block' : 'flag', wouldBlock };
}

/** Folds findings into a decision: the first block wins, any finding flags. */
export function decide(findings: Finding[], extra: Partial<Decision> = {}): Decision {
  const blockedBy = findings.find((f) => f.action === 'block');
  const action: Action = blockedBy ? 'block' : findings.length ? 'flag' : 'allow';
  return { ...extra, action, findings, blockedBy };
}
