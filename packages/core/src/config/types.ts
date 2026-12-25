import type { TrustProxy } from '../ip/client.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { ResolvedTenant } from '../tenant/config.ts';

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

/**
 * What a rate limit counts a request under: the client address, the user
 * set with `setUser`, or a function of the request. `undefined` from the
 * function means not counted, as for a request without an address.
 */
export type RateLimitKey = 'ip' | 'user' | ((request: NormalizedRequest) => string | undefined);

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
  /** Default `'ip'`. `'user'` counts only once `setUser` named the user (Node). */
  key?: RateLimitKey;
  /**
   * `'all'` (default) counts every request. `'failures'` counts a request
   * only when its response status is 400 or more (login brute force); Node
   * and the Next guards only, a config error elsewhere.
   */
  count?: 'all' | 'failures';
}

/** A path only the listed addresses may reach (rule `ip.restrict`). */
export interface RestrictEntry {
  /** Path pattern (see `compilePathPattern`). */
  path: string;
  /** Addresses or CIDRs allowed on the path. */
  ips: readonly string[];
}

export interface PengesaConfig {
  /** `monitor` (default) only reports; `block` stops attacks; `off` does nothing. */
  mode?: Mode;
  /** Per-rule settings by rule id. */
  rules?: Readonly<Record<string, RuleSetting>>;
  allow?: readonly AllowEntry[];
  /** Refused clients: addresses/CIDRs, and user ids named by `setUser` (rule `user.deny`). */
  deny?: {
    ips?: readonly string[];
    users?: readonly string[];
    /**
     * User agents refused under `ua.deny`: case-insensitive substrings, or
     * a named group such as `'group:ai-crawlers'`.
     */
    userAgents?: readonly string[];
  };
  /** Paths refused to every address outside their list. */
  restrict?: readonly RestrictEntry[];
  trustProxy?: TrustProxy;
  rateLimits?: readonly RateLimitConfig[];
  body?: {
    /** Largest body inspected, in bytes. Default 1 MiB. */
    maxBytes?: number;
  };
  /** Time after which request inspection gives up and allows. Default 20 ms. */
  timeBudgetMs?: number;
  /**
   * Attack waves (rule `wave.scan`). `block` refuses an address that ran a
   * wave, in this instance only, for that long (`'10m'`), once `wave.scan`
   * is set to `block`.
   */
  waves?: { block?: number | string };
  /**
   * Hosts the app may connect to: names, `*.example.com` (subdomains) and
   * `host:port`. Any other host is reported under `outbound.deny` (Node).
   * Not set: outbound hosts are not checked.
   */
  outbound?: { allow?: readonly string[] };
  /**
   * Programs the app may start while it serves a request or a job: a name
   * (`ffmpeg`) or a path (`/usr/bin/git`), as the call writes it. Any other is
   * reported under `shell.deny` (Node). Not set: programs are not checked.
   */
  commands?: { allow?: readonly string[] };
  /**
   * Tenant isolation (rule `tenant.sink`, Node): in a request with a tenant
   * set by `setTenant`, a query on a checked table must filter `column` on
   * that tenant. With `setting` in place of `column`, for apps whose isolation
   * is the row-level security of Postgres: the connection must hold that
   * tenant in this setting. `tables` limits the check (all tables when
   * absent); `ignore` leaves tables out.
   */
  tenant?: { tables?: readonly string[]; ignore?: readonly string[] } & (
    | { column: string; setting?: undefined }
    | { setting: string; column?: undefined }
  );
}

export interface ResolvedRateLimit {
  id: string;
  path: string | undefined;
  methods: readonly string[] | undefined;
  limit: number;
  windowMs: number;
  key: RateLimitKey;
  count: 'all' | 'failures';
}

export interface ResolvedConfig {
  mode: Mode;
  /** True when `PENGESA_MODE` is in force: nothing blocks, whatever the rule settings. */
  forcedByEnv: boolean;
  rules: Readonly<Record<string, RuleSetting>>;
  allow: readonly AllowEntry[];
  denyIps: readonly string[];
  denyUsers: readonly string[];
  denyUserAgents: readonly string[];
  restrict: readonly RestrictEntry[];
  trustProxy: TrustProxy;
  rateLimits: readonly ResolvedRateLimit[];
  maxBodyBytes: number;
  timeBudgetMs: number;
  /** How long an address that ran an attack wave is refused; 0 when not set. */
  waveBlockMs: number;
  /** `outbound.allow`; undefined when outbound hosts are not checked. */
  outboundAllow: readonly string[] | undefined;
  /** `commands.allow`; undefined when programs are not checked. */
  commandsAllow: readonly string[] | undefined;
  /** `tenant`; undefined when tenant isolation is not checked. */
  tenant: ResolvedTenant | undefined;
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
  'restrict',
  'trustProxy',
  'rateLimits',
  'body',
  'timeBudgetMs',
  'waves',
  'outbound',
  'commands',
  'tenant',
]);
