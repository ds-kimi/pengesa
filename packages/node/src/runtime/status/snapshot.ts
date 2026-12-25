import type { DetectorState, HookRecord, PengesaConfig } from '@pengesa/core';
import type { ProtectionReport } from '../../tenant/protection/tell/report.ts';
import type { RouteRecord } from '../routes/record.ts';
import type { Runtime } from '../runtime.ts';

/**
 * What a running application knows about itself, written where `pengesa
 * doctor` reads it. The CLI runs in another process and cannot see hooks or
 * counters any other way.
 */
export interface StatusSnapshot {
  schema: 1;
  pid: number;
  root: string;
  version: string;
  startedAt: string;
  updatedAt: string;
  /** The configuration as passed to `install()`, functions left out. */
  config: PengesaConfig;
  mode: Runtime['config']['mode'];
  forcedByEnv: boolean;
  trustProxy: Runtime['config']['trustProxy'];
  rateLimits: number;
  /** `memory`, or the class name of the store passed in. */
  store: string;
  hooks: HookRecord[];
  callsWithoutContext: number;
  /** Requests seen, those with `X-Forwarded-For`, those that ran out of `timeBudgetMs`. */
  requests: { seen: number; forwarded: number; cut?: number };
  /** Calls of `setUser` and `setTenant` that named somebody in a request. */
  named?: { users: number; tenants: number };
  /** Hosts the app connected to, as `host:port`, bounded (see `outbound.allow`). */
  outboundHosts?: string[];
  /** Programs started while a request or a job was served, bounded (see `commands.allow`). */
  programs?: string[];
  /** Command lines among them that could not be read whole. */
  unreadCommands?: number;
  /** Routes seen, with the sinks they reached and their parameter names (see `pengesa routes`). */
  routes?: RouteRecord[];
  /** Request rules in use: none after `install()` alone. */
  requestRules?: number;
  /** With `tenant.setting`: the row-level security of each database used, as far as it is known. */
  protection?: ProtectionReport[];
  /** What the startup line warned of. */
  warnings?: readonly string[];
  /** The application's detectors, and whether one was switched off. */
  detectors?: DetectorState[];
}
