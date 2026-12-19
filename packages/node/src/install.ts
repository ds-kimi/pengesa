import {
  compileAllow,
  createEngine,
  type EngineOptions,
  type PengesaConfig,
  parseIp,
  stdoutSink,
} from '@pengesa/core';
import { hookDispatch } from './dispatch/hook.ts';
import { hookReport } from './runtime/hooks.ts';
import { getRuntime, type Runtime, setRuntime } from './runtime/runtime.ts';
import { hookPg } from './sinks/pg/auto.ts';

export interface InstallOptions extends EngineOptions {
  /** Folder of the application, where its drivers are resolved. Default: the working directory. */
  root?: string;
  /** Where the startup line goes. Default: `console.log`. Pass `false` for silence. */
  log?: ((line: string) => void) | false;
}

function createRuntime(config: PengesaConfig, options: InstallOptions): Runtime {
  const sinks = options.sinks ?? [stdoutSink()];
  const engine = createEngine(config, { ...options, sinks });
  const allow = compileAllow(engine.config.allow);
  const { rateLimits, denyIps } = engine.config;
  return {
    engine,
    config: engine.config,
    sinks,
    inspectsRequests: Boolean(options.rules?.length || rateLimits.length || denyIps.length),
    allow: (path, ip) => allow(path, ip === undefined ? null : parseIp(ip)),
    onError: options.onError ?? ((error) => console.error('[pengesa]', error)),
  };
}

/** One line that says what is on, in the words `doctor` uses. */
export function startupLine(runtime: Runtime): string {
  const { mode, forcedByEnv, warnings } = runtime.config;
  const parts = [`mode ${mode}${forcedByEnv ? ' (forced by PENGESA_MODE)' : ''}`];
  if (mode !== 'off') {
    for (const hook of hookReport().hooks) parts.push(`${hook.name}: ${hook.text}`);
  }
  return [`[pengesa] ${parts.join(' · ')}`, ...warnings.map((w) => `[pengesa] ${w}`)].join('\n');
}

/**
 * Installs pengesa in this Node process: the request layer in front of
 * every HTTP server and the hooks on the sinks. Call it once at startup. A
 * second call, also from a second bundled copy, returns the first
 * installation. With mode `off` nothing is hooked at all. Throws only for
 * an invalid configuration.
 */
export function install(config: PengesaConfig = {}, options: InstallOptions = {}): Runtime {
  const existing = getRuntime();
  if (existing) return existing;
  const runtime = createRuntime(config, options);
  setRuntime(runtime);
  if (runtime.config.mode !== 'off') {
    try {
      hookDispatch();
      hookPg(options.root);
    } catch (error) {
      runtime.onError(error);
    }
  }
  const log = options.log ?? ((line: string) => console.log(line));
  if (log) log(startupLine(runtime));
  return runtime;
}
