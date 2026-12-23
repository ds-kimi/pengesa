import { readFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PengesaConfig } from '@pengesa/core';
import type { Status } from '../doctor/status.ts';
import { parseJson } from './cases/case.ts';

export interface LoadedConfig {
  config: PengesaConfig;
  /** Where it came from, for the report. */
  source: string;
}

interface Exports {
  default?: Exports;
  config?: unknown;
}

/** What a CommonJS file exports arrives whole as `default`, its own `default` and `config` inside. */
function exported({ default: main, config }: Exports): unknown {
  return main?.default ?? main?.config ?? main ?? config;
}

/**
 * A config file: JSON, or a module whose default export (or `config`
 * export) is the config. TypeScript modules load where Node strips types
 * (22.18 and later).
 */
async function fromFile(file: string): Promise<PengesaConfig> {
  const path = resolve(file);
  const isJson = extname(path) === '.json';
  const config = isJson
    ? parseJson(readFileSync(path, 'utf8'), basename(path))
    : exported((await import(pathToFileURL(path).href)) as Exports);
  // Anything else would be replayed as the defaults, without a word.
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new Error(
      isJson
        ? `${file} holds no pengesa config: it must be a JSON object`
        : `${file} has no default or \`config\` export holding a pengesa config`,
    );
  return config as PengesaConfig;
}

/**
 * The config to replay against: `--config` first, then the one the running
 * app was started with (from its status file), else the defaults.
 */
export async function loadConfig(file: string | undefined, status: Status): Promise<LoadedConfig> {
  if (file) return { config: await fromFile(file), source: basename(file) };
  if (status.snapshot) return { config: status.snapshot.config, source: 'the running app' };
  return { config: {}, source: 'defaults (no --config, no running app)' };
}
