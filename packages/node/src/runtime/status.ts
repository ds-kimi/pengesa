import { type PengesaConfig, VERSION } from '@pengesa/core';
import type { InstallOptions } from '../install.ts';
import { recordCalls } from './routes/calls.ts';
import type { Runtime } from './runtime.ts';
import { type Live, live } from './status/live.ts';
import type { StatusSnapshot } from './status/snapshot.ts';
import { isHeld, replaceFile, statusTarget } from './status-file.ts';

/** How often the snapshot is refreshed. It is only rewritten when it changed. */
const INTERVAL_MS = 2000;
/** Times in a row that another process may have the file open before it is given up. */
const MAX_HELD = 15;

type Fixed = Omit<StatusSnapshot, 'updatedAt' | keyof Live>;

/**
 * Writes the snapshot now and again whenever it changes. A write that fails
 * (read-only disk, no temporary folder) stops the writer after one report:
 * the application runs the same without it.
 */
function startStatus(runtime: Runtime, fixed: Fixed, file: string): void {
  let last = '';
  let held = 0;
  const timer = setInterval(write, INTERVAL_MS);
  timer.unref();
  function write(): void {
    try {
      const current = JSON.stringify(live());
      if (current === last) return;
      const head = JSON.stringify({ ...fixed, updatedAt: new Date().toISOString() });
      // The two objects as one: the inventory can be a megabyte, and is written out once.
      replaceFile(file, `${head.slice(0, -1)},${current.slice(1)}`);
      last = current;
      held = 0;
    } catch (error) {
      if (isHeld(error) && ++held < MAX_HELD) return;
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
