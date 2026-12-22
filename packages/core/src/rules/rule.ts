import type { ResolvedConfig } from '../config/types.ts';
import type { ValueSource } from '../request/body/types.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { RateLimitRetry } from './answer/limited.ts';

/**
 * `stable` rules block in block mode. `preview` rules only flag until they
 * are promoted in a later release (D15).
 */
export type Level = 'stable' | 'preview';

/** When a rule runs: on the request line and headers, or once the body is known. */
export type Phase = 'request' | 'body';

export interface RuleMatch {
  /** Short reason, safe to log. */
  reason: string;
  source?: ValueSource | undefined;
  key?: string | undefined;
  /** The offending value; truncated and redacted before it is logged. */
  value?: string | undefined;
  /** Set by a rate limit: when the client may come back. */
  retry?: RateLimitRetry | undefined;
}

export interface RuleContext {
  /** Decoded variants of a value (see `variants`), cached for the request. */
  variants(value: string): readonly string[];
  /** `deny.userAgents` from the config, for the rule that applies it. */
  denyUserAgents?: readonly string[];
}

export interface Rule {
  /** Permanent id. Never renamed or reused. */
  readonly id: string;
  readonly level: Level;
  readonly phase: Phase;
  readonly description: string;
  check(request: NormalizedRequest, context: RuleContext): RuleMatch | null | undefined;
  /** Problems with the config as this rule reads it; checked at startup. */
  checkConfig?(config: ResolvedConfig): readonly string[];
}

/** Rule ids that belong to the engine itself. */
export const ENGINE_RULES: Readonly<
  Record<
    | 'ipDeny'
    | 'ipRestrict'
    | 'rateLimit'
    | 'origin'
    | 'userDeny'
    | 'wave'
    | 'hold'
    | 'outboundDeny',
    { id: string; level: Level }
  >
> = {
  ipDeny: { id: 'ip.deny', level: 'stable' },
  // An address outside the list of a `restrict` path.
  ipRestrict: { id: 'ip.restrict', level: 'stable' },
  rateLimit: { id: 'ratelimit', level: 'stable' },
  // A server action or route posted from another site (cross-site request
  // forgery), as checked by the framework guards.
  origin: { id: 'csrf.origin', level: 'stable' },
  // A user id on `deny.users`, once `setUser` named the user.
  userDeny: { id: 'user.deny', level: 'stable' },
  // Many probe paths from one address in a short time (an attack wave).
  wave: { id: 'wave.scan', level: 'preview' },
  // A client held after a reviewer read its reported requests.
  hold: { id: 'judge.hold', level: 'preview' },
  // A connection to a host missing from `outbound.allow`.
  outboundDeny: { id: 'outbound.deny', level: 'stable' },
};

const RULE_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

/** Problem with a rule definition, or undefined when it is valid. */
export function checkRule(rule: Rule): string | undefined {
  if (!RULE_ID.test(rule.id))
    return `rule id "${rule.id}" must be lowercase words joined by "." or "-"`;
  if (rule.id.startsWith('app.'))
    return `rule id "${rule.id}": "app." is kept for the detectors of the application`;
  if (rule.level !== 'stable' && rule.level !== 'preview')
    return `rule "${rule.id}" has an unknown level`;
  if (rule.phase !== 'request' && rule.phase !== 'body')
    return `rule "${rule.id}" has an unknown phase`;
  if (typeof rule.check !== 'function') return `rule "${rule.id}" has no check function`;
  return undefined;
}
