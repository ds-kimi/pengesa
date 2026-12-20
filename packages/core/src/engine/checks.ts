import type { ResolvedConfig } from '../config/types.ts';
import type { IpList } from '../ip/cidr.ts';
import type { ParsedIp } from '../ip/parse.ts';
import type { RestrictCheck } from '../ip/restrict.ts';
import type { RateLimitWho } from '../ratelimit/key.ts';
import { type CompiledRateLimit, checkRateLimits } from '../ratelimit/limiter.ts';
import type { RateLimitStore } from '../ratelimit/store.ts';
import type { NormalizedRequest } from '../request/types.ts';
import { isSkipped, type Skips } from '../rules/allow.ts';
import type { Finding } from '../rules/decision.ts';
import { toFinding } from '../rules/evaluate.ts';
import { ENGINE_RULES } from '../rules/rule.ts';

export interface EngineChecks {
  config: ResolvedConfig;
  deny: IpList;
  restrict: RestrictCheck;
  denyUsers: ReadonlySet<string>;
  limits: readonly CompiledRateLimit[];
  store: RateLimitStore;
  now(): number;
}

/** The deny list as a finding. */
export function denyFinding(
  checks: EngineChecks,
  ip: ParsedIp | null,
  ipText: string | undefined,
  skips: Skips,
): Finding | undefined {
  if (!ip || isSkipped(skips, ENGINE_RULES.ipDeny.id) || !checks.deny.has(ip)) return undefined;
  return toFinding(checks.config, ENGINE_RULES.ipDeny, {
    reason: 'client address is on the deny list',
    value: ipText,
  });
}

/**
 * `restrict` as a finding. A request without a known address is not
 * refused: nothing proves it comes from outside.
 */
export function restrictFinding(
  checks: EngineChecks,
  path: string,
  ip: ParsedIp | null,
  ipText: string | undefined,
  skips: Skips,
): Finding | undefined {
  if (!ip || isSkipped(skips, ENGINE_RULES.ipRestrict.id)) return undefined;
  const broken = checks.restrict(path, ip);
  if (!broken) return undefined;
  return toFinding(checks.config, ENGINE_RULES.ipRestrict, {
    reason: `client address is not allowed on ${broken.path}`,
    value: ipText,
  });
}

/** `deny.ips`, then `restrict`: the checks on the client address alone. */
export function addressFinding(
  checks: EngineChecks,
  path: string,
  ip: ParsedIp | null,
  ipText: string | undefined,
  skips: Skips,
): Finding | undefined {
  return denyFinding(checks, ip, ipText, skips) ?? restrictFinding(checks, path, ip, ipText, skips);
}

/** Counts the request against the rate limits; a finding when one is exceeded. */
export async function rateLimitFinding(
  checks: EngineChecks,
  request: NormalizedRequest,
  who: RateLimitWho,
  skips: Skips,
): Promise<Finding | undefined> {
  if (!checks.limits.length || isSkipped(skips, ENGINE_RULES.rateLimit.id)) return undefined;
  const hit = await checkRateLimits(checks.limits, checks.store, request, who, checks.now());
  if (!hit) return undefined;
  return toFinding(checks.config, ENGINE_RULES.rateLimit, {
    reason: `rate limit "${hit.id}" exceeded: ${Math.ceil(hit.count)} requests for ${hit.limit} per ${hit.windowMs} ms`,
    key: hit.id,
    retry: { limit: hit.limit, windowMs: hit.windowMs, resetMs: hit.resetMs },
  });
}

/** The user deny list as a finding. */
export function userDenyFinding(
  checks: EngineChecks,
  user: string,
  skips: Skips,
): Finding | undefined {
  if (isSkipped(skips, ENGINE_RULES.userDeny.id) || !checks.denyUsers.has(user)) return undefined;
  return toFinding(checks.config, ENGINE_RULES.userDeny, {
    reason: 'user is on the deny list',
    value: user,
  });
}
