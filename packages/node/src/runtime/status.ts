import fs from 'node:fs';
import { join } from 'node:path';
import {
  type DetectorState,
  detectorStates,
  type HookRecord,
  type PengesaConfig,
  VERSION,
} from '@pengesa/core';
import type { InstallOptions } from '../install.ts';
import { seenHosts } from '../sinks/outbound/allowed.ts';
import { recordCalls } from './routes/calls.ts';
import { type RouteRecord, routeList } from './routes/record.ts';
import { getRuntime, type Runtime, state } from './runtime.ts';
import { statusTarget } from './status-file.ts';

// Taken when this module loads, before `install()` hooks `fs`: the snapshot
// must not pass through the `fs` hook, or the hook would count pengesa's own
// write as a real call and report itself active. `writeFileSync` is not
// used because Node implements it with a lookup of `fs.openSync`, which by
// then is the hooked one.
const { closeSync, mkdirSync, openSync, renameSync, writeSync } = fs;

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
  /** Requests seen at dispatch, and how many carried `X-Forwarded-For`. */
  requests: { seen: number; forwarded: number };
  /** Hosts the app connected to, as `host:port`, bounded (see `outbound.allow`). */
  outboundHosts?: string[];
  /** Routes seen, with the sinks they reached and their parameter names (see `pengesa routes`). */
  routes?: RouteRecord[];
  /** The application's detectors, and whether one was switched off. */
  detectors?: DetectorState[];
}

type Live = Pick<
  StatusSnapshot,
  'hooks' | 'callsWithoutContext' | 'requests' | 'outboundHosts' | 'routes' | 'detectors'
>;
type Fixed = Omit<StatusSnapshot, 'updatedAt' | keyof Live>;

function live(): Live {
  const { hooks, counters } = state();
  return {
    hooks: [...hooks.values()].map((hook) => ({ ...hook })),
    callsWithoutContext: counters.get('sink.no-context') ?? 0,
    requests: {
      seen: counters.get('request.seen') ?? 0,
      forwarded: counters.get('request.forwarded') ?? 0,
    },
    outboundHosts: [...seenHosts()],
    routes: routeList(),
    detectors: detectorStates(getRuntime()?.detectors),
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
      mkdirSync(join(file, '..'), { recursive: true });
      const fd = openSync(`${file}.tmp`, 'w', 0o600);
      try {
        writeSync(fd, body);
      } finally {
        closeSync(fd);
      }
      renameSync(`${file}.tmp`, file);
    } catch (error) {
      clearInterval(timer);
      runtime.onError(new Error(`status file ${file}: ${String(error)}`));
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
    const { mode, forcedByEnv, trustProxy, rateLimits } = runtime.config;
    const store = options.store ? options.store.constructor.name : 'memory';
    const base = { schema: 1 as const, pid: process.pid, root, version: VERSION };
    const started = { startedAt: new Date().toISOString(), config: structuredJson(config) };
    const settings = { mode, forcedByEnv, trustProxy, rateLimits: rateLimits.length, store };
    startStatus(runtime, { ...base, ...started, ...settings }, file);
  } catch (error) {
    runtime.onError(error);
  }
}

/** The configuration as JSON keeps it: a value JSON drops is left out. */
function structuredJson(config: PengesaConfig): PengesaConfig {
  return JSON.parse(JSON.stringify(config)) as PengesaConfig;
}
