import { syncBuiltinESMExports } from 'node:module';
import {
  type BlockResponder,
  compileAllow,
  compileDetectors,
  createEngine,
  type EngineOptions,
  type PengesaConfig,
  parseIp,
  safely,
  stdoutSink,
} from '@pengesa/core';
import { keepGiven, warnDifferent } from './again.ts';
import { quietSinks } from './detectors/quiet.ts';
import { hookDispatch } from './dispatch/hook.ts';
import { hookReport } from './runtime/hooks.ts';
import { getRuntime, type Runtime, setRuntime } from './runtime/runtime.ts';
import { keepStatus } from './runtime/status.ts';
import { hookCode, hookEval } from './sinks/code/patch.ts';
import { hookDrivers } from './sinks/db/auto.ts';
import { hookFs } from './sinks/fs/patch.ts';
import { hookOutbound } from './sinks/outbound/index.ts';
import { hookChildProcess } from './sinks/shell/patch.ts';

export interface InstallOptions extends EngineOptions {
  /** Folder of the application, where its drivers are resolved. Default: the working directory. */
  root?: string;
  /** Where the startup line goes. Default: `console.log`. Pass `false` for silence. */
  log?: ((line: string) => void) | false;
  /**
   * Hooks on Node's own modules, all on by default. `fs` is a preview: set
   * it to `false` to leave the file system untouched. `dispatch: false`
   * leaves HTTP servers alone; requests are then seen only where the app
   * wraps a handler (`guardRoute`, `guardAction`, an adapter). `code`
   * hooks `Function` and `vm`. `eval` is off by default: replacing it turns
   * every direct `eval` in the application into an indirect one.
   */
  hooks?: {
    dispatch?: boolean;
    childProcess?: boolean;
    outbound?: boolean;
    fs?: boolean;
    code?: boolean;
    eval?: boolean;
  };
  /**
   * Chooses the answer to a blocked request. Default: JSON for API clients,
   * a short HTML page for browsers, both with status 403.
   */
  blockResponse?: BlockResponder;
  /**
   * File where the running state (hooks seen, calls without a context,
   * mode) is kept for `pengesa doctor`. Default: a file in the temporary
   * folder named after `root`, except in production and under a test runner;
   * `PENGESA_STATUS_FILE` sets it anywhere. `false` writes nothing.
   */
  status?: string | false;
}

/**
 * Puts every hook in place. Each one is tried on its own: a hook that
 * cannot be installed is reported and the others still are.
 */
function installHooks(runtime: Runtime, options: InstallOptions): void {
  const { dispatch = true, childProcess = true, outbound = true, fs = true } = options.hooks ?? {};
  const { code = true, eval: evaluate = false } = options.hooks ?? {};
  const steps: Array<[boolean, () => void]> = [
    [dispatch, hookDispatch],
    [true, () => hookDrivers(options.root)],
    [childProcess, hookChildProcess],
    [outbound, hookOutbound],
    [fs, hookFs],
    [code, hookCode],
    [evaluate, hookEval],
    // `import { exec } from 'node:child_process'` reads a copy of the
    // export taken when the module was first loaded.
    [childProcess || fs || outbound || code, syncBuiltinESMExports],
  ];
  for (const [wanted, step] of steps) {
    try {
      if (wanted) step();
    } catch (error) {
      runtime.onError(error);
    }
  }
}

function createRuntime(config: PengesaConfig, options: InstallOptions): Runtime {
  const { now = Date.now } = options;
  const onError = safely(options.onError ?? ((error) => console.error('[pengesa]', error)));
  const given = options.sinks ?? [stdoutSink()];
  const sinks = options.detectors?.length ? quietSinks(given) : given;
  // The hooks run the detectors: at dispatch the engine has no body for them.
  const { detectors, ...rest } = options;
  const engine = createEngine(config, { ...rest, sinks, countsFailures: true });
  const allow = compileAllow(engine.config.allow);
  const { denyIps, restrict } = engine.config;
  const rateLimits = engine.config.rateLimits.filter((limit) => limit.key !== 'user');
  const failures = engine.config.rateLimits.some((limit) => limit.count === 'failures');
  return {
    engine,
    config: engine.config,
    sinks,
    detectors: compileDetectors(detectors, { config: engine.config, now, onError }),
    // A failures limit keyed by user still needs dispatch to watch the response.
    inspectsRequests: Boolean(
      options.rules?.length || rateLimits.length || denyIps.length || restrict.length || failures,
    ),
    countsFailures: failures,
    allow: (paths, ip) => allow(paths, ip === undefined ? null : parseIp(ip)),
    blockResponse: options.blockResponse,
    onError,
  };
}

/** One line that says what is on, in the words `doctor` uses. */
export function startupLine(runtime: Runtime): string {
  const { mode, forcedByEnv, warnings } = runtime.config;
  const parts = [`mode ${mode}${forcedByEnv ? ' (forced by PENGESA_MODE)' : ''}`];
  if (mode !== 'off') {
    const { hooks } = hookReport();
    const missing = hooks.filter((hook) => hook.status === 'not-on-disk');
    for (const hook of hooks) {
      if (hook.status !== 'not-on-disk') parts.push(`${hook.name}: ${hook.text}`);
    }
    // Most applications use one driver; the others share one entry.
    if (missing[0]) parts.push(`${missing.map((h) => h.name).join(', ')}: ${missing[0].text}`);
  }
  return [`[pengesa] ${parts.join(' · ')}`, ...warnings.map((w) => `[pengesa] ${w}`)].join('\n');
}

/**
 * Installs pengesa in this Node process: the request layer in front of
 * every HTTP server and the hooks on the sinks. Call it once at startup. A
 * second call, also from a second bundled copy, returns the first installation
 * and reports what it wanted otherwise. Mode `off` hooks nothing. Throws only
 * for an invalid configuration.
 */
export function install(config: PengesaConfig = {}, options: InstallOptions = {}): Runtime {
  const existing = getRuntime();
  if (existing) return warnDifferent(existing, config, options);
  const runtime = createRuntime(config, options);
  setRuntime(runtime);
  keepGiven(config);
  if (runtime.config.mode !== 'off') installHooks(runtime, options);
  keepStatus(runtime, config, options);
  const log = options.log ?? ((line: string) => console.log(line));
  if (log) log(startupLine(runtime));
  return runtime;
}
