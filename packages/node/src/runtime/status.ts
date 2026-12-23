import {
  type DetectorState,
  detectorStates,
  type HookRecord,
  type PengesaConfig,
  VERSION,
} from '@pengesa/core';
import type { InstallOptions } from '../install.ts';
import { seenHosts } from '../sinks/outbound/allowed.ts';
import { seenPrograms, UNREAD_COMMANDS } from '../sinks/shell/allowed.ts';
import { recordCalls } from './routes/calls.ts';
import { type RouteRecord, routeList } from './routes/record.ts';
import { getRuntime, type Runtime, state } from './runtime.ts';
import { replaceFile, statusTarget } from './status-file.ts';

/** How often the snapshot is refreshed. It is only rewritten when it changed. */
const INTERVAL_MS = 2000;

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
  /** What the startup line warned of. */
  warnings?: readonly string[];
  /** The application's detectors, and whether one was switched off. */
  detectors?: DetectorState[];
}

type Live = Pick<
  StatusSnapshot,
  | 'hooks'
  | 'callsWithoutContext'
  | 'requests'
  | 'named'
  | 'outboundHosts'
  | 'programs'
  | 'unreadCommands'
  | 'routes'
  | 'detectors'
  | 'requestRules'
>;
type Fixed = Omit<StatusSnapshot, 'updatedAt' | keyof Live>;

function live(): Live {
  const { hooks, counters } = state();
  const cut = counters.get('request.cut');
  const unread = counters.get(UNREAD_COMMANDS);
  return {
    hooks: [...hooks.values()].map((hook) => ({ ...hook })),
    callsWithoutContext: counters.get('sink.no-context') ?? 0,
    requests: {
      seen: counters.get('request.seen') ?? 0,
      forwarded: counters.get('request.forwarded') ?? 0,
      ...(cut && { cut }),
    },
    named: {
      users: counters.get('user.named') ?? 0,
      tenants: counters.get('tenant.named') ?? 0,
    },
    outboundHosts: [...seenHosts()],
    programs: [...seenPrograms()],
    ...(unread && { unreadCommands: unread }),
    routes: routeList(),
    detectors: detectorStates(getRuntime()?.detectors),
    requestRules: getRuntime()?.requestRules ?? 0,
  };
}

/**
 * Writes the snapshot now and again whenever it changes. A write that fails
 * (read-only disk, no temporary folder) stops the writer after one report:
 * the application runs the same without it.
 */
function startStatus(runtime: Runtime, fixed: Fixed, file: string): void {
  let last = '';
  const timer = setInterval(write, INTERVAL_MS);
  timer.unref();
  function write(): void {
    try {
      const current = JSON.stringify(live());
      if (current === last) return;
      last = current;
      const body = JSON.stringify({ ...fixed, updatedAt: new Date().toISOString(), ...live() });
      replaceFile(file, body);
    } catch (error) {
      clearInterval(timer);
      runtime.onError(
        new Error(
          `the file that pengesa doctor reads cannot be written, and nothing else changes: ${String(error)}`,
        ),
      );
    }
  }
  write();
}

/** Starts the snapshot `pengesa doctor` reads, when one is wanted. */
export function keepStatus(runtime: Runtime, config: PengesaConfig, options: InstallOptions): void {
  try {
    const root = options.root ?? process.cwd();
    const file = statusTarget(options.status, root);
    if (!file) return;
    // With `mode: 'off'` no query is checked, so none can be told from an attack.
    if (runtime.config.mode !== 'off') recordCalls();
    const { mode, forcedByEnv, trustProxy, rateLimits, warnings } = runtime.config;
    const store = options.store ? options.store.constructor.name : 'memory';
    const base = { schema: 1 as const, pid: process.pid, root, version: VERSION };
    const started = { startedAt: new Date().toISOString(), config: structuredJson(config) };
    const settings = {
      mode,
      forcedByEnv,
      trustProxy,
      rateLimits: rateLimits.length,
      store,
      warnings,
    };
    startStatus(runtime, { ...base, ...started, ...settings }, file);
  } catch (error) {
    runtime.onError(error);
  }
}

/** The configuration as JSON keeps it: a value JSON drops is left out. */
function structuredJson(config: PengesaConfig): PengesaConfig {
  return JSON.parse(JSON.stringify(config)) as PengesaConfig;
}
