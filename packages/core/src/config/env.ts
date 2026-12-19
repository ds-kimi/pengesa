import type { Mode } from './types.ts';

export type Env = Readonly<Record<string, string | undefined>>;

function readEnvMode(env: Env | undefined): string | undefined {
  if (env) return env.PENGESA_MODE;
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.PENGESA_MODE;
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
