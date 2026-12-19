import { readFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PengesaConfig } from '@pengesa/core';
import type { Status } from '../doctor/status.ts';

export interface LoadedConfig {
  config: PengesaConfig;
  /** Where it came from, for the report. */
  source: string;
}

/**
 * A config file: JSON, or a module whose default export (or `config`
 * export) is the config. TypeScript modules load where Node strips types
 * (22.18 and later).
 */
async function fromFile(file: string): Promise<PengesaConfig> {
  const path = resolve(file);
  if (extname(path) === '.json') return JSON.parse(readFileSync(path, 'utf8')) as PengesaConfig;
  const module = (await import(pathToFileURL(path).href)) as {
    default?: PengesaConfig;
    config?: PengesaConfig;
  };
  const config = module.default ?? module.config;
  if (!config || typeof config !== 'object')
    throw new Error(`${file} has no default or \`config\` export holding a pengesa config`);
  return config;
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
