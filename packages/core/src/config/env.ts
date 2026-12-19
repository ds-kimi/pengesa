import type { Mode } from './types.ts';

export type Env = Readonly<Record<string, string | undefined>>;

interface DenyingRuntime {
  Deno?: { permissions?: { querySync?(d: { name: string; variable: string }): { state: string } } };
  process?: { env?: Record<string, string | undefined> };
}

// Deno asks the user, or throws under `--no-prompt`, when a program reads a
// variable it was not allowed to. Neither may happen at startup, so the
// variable is read only when access is already granted; otherwise the kill
// switch is unavailable, which is the state the user chose.
function envReadable(runtime: DenyingRuntime): boolean {
  const query = runtime.Deno?.permissions?.querySync;
  if (!query) return true;
  try {
    const answer = query.call(runtime.Deno?.permissions, { name: 'env', variable: 'PENGESA_MODE' });
    return answer.state === 'granted';
  } catch {
    return false;
  }
}

function readEnvMode(env: Env | undefined): string | undefined {
  if (env) return env.PENGESA_MODE;
  const runtime = globalThis as DenyingRuntime;
  if (!envReadable(runtime)) return undefined;
  try {
    return runtime.process?.env?.PENGESA_MODE;
  } catch {
    // A runtime that guards its environment some other way: same as unset.
    return undefined;
  }
}

/**
 * Applies the `PENGESA_MODE` kill switch. It can only lower protection (`off`
 * or `monitor`), so it undoes a bad block without a deploy; any other value
 * is ignored with a warning.
 */
export function applyEnvMode(
  mode: Mode,
  env: Env | undefined,
  warnings: string[],
): { mode: Mode; forcedByEnv: boolean } {
  const envMode = readEnvMode(env)?.trim().toLowerCase();
  if (!envMode) return { mode, forcedByEnv: false };
  if (envMode === 'off' || envMode === 'monitor') {
    // Forced even when the mode already matches: per-rule "block" settings
    // must not survive the kill switch either.
    return { mode: envMode === 'off' || mode === 'block' ? envMode : mode, forcedByEnv: true };
  }
  warnings.push(
    `PENGESA_MODE="${envMode}" ignored: only "off" or "monitor" can be forced from the environment`,
  );
  return { mode, forcedByEnv: false };
}
