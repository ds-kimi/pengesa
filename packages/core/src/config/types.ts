import type { TrustProxy } from '../ip/client.ts';

export type Mode = 'off' | 'monitor' | 'block';
export type RuleSetting = 'off' | 'monitor' | 'block';

/** Skip rules for matching requests. Every field given must match. */
export interface AllowEntry {
  /** Path pattern (see `compilePathPattern`). */
  path?: string;
  /** Address or CIDR of the client. */
  ip?: string;
  /** Rule ids to skip. Without it, every rule is skipped. */
  rules?: readonly string[];
}

export interface RateLimitConfig {
  /** Name shown in events; also part of the store key. */
  id: string;
  /** Path pattern; every path when omitted. */
  path?: string;
  /** Methods counted; every method when omitted. */
  methods?: readonly string[];
  /** Requests allowed per window. */
  limit: number;
  /** Window length: milliseconds, or `'30s'`, `'1m'`, `'1h'`. */
  window: number | string;
}

export interface PengesaConfig {
  /** `monitor` (default) only reports; `block` stops attacks; `off` does nothing. */
  mode?: Mode;
  /** Per-rule settings by rule id. */
  rules?: Readonly<Record<string, RuleSetting>>;
  allow?: readonly AllowEntry[];
  deny?: { ips?: readonly string[] };
  trustProxy?: TrustProxy;
  rateLimits?: readonly RateLimitConfig[];
  body?: {
    /** Largest body inspected, in bytes. Default 1 MiB. */
    maxBytes?: number;
  };
  /** Time after which request inspection gives up and allows. Default 20 ms. */
  timeBudgetMs?: number;
}

export interface ResolvedRateLimit {
  id: string;
  path: string | undefined;
  methods: readonly string[] | undefined;
  limit: number;
  windowMs: number;
}

export interface ResolvedConfig {
  mode: Mode;
  /** True when `PENGESA_MODE` is in force: nothing blocks, whatever the rule settings. */
  forcedByEnv: boolean;
  rules: Readonly<Record<string, RuleSetting>>;
  allow: readonly AllowEntry[];
  denyIps: readonly string[];
  trustProxy: TrustProxy;
  rateLimits: readonly ResolvedRateLimit[];
  maxBodyBytes: number;
  timeBudgetMs: number;
  /** Notes for the startup line, such as an ignored `PENGESA_MODE` value. */
  warnings: readonly string[];
}

export const DEFAULT_MAX_BODY_BYTES: number = 1024 * 1024;
export const DEFAULT_TIME_BUDGET_MS: number = 20;
export const MODES: readonly string[] = ['off', 'monitor', 'block'];
export const KNOWN_KEYS: ReadonlySet<string> = new Set([
  'mode',
  'rules',
  'allow',
  'deny',
  'trustProxy',
  'rateLimits',
  'body',
  'timeBudgetMs',
]);
