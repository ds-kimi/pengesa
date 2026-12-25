import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SETTINGS_FILE = 'pengesa/forge.json';

/** What `pengesa/forge.json` tells forge about the app. */
export interface ForgeSettings {
  /** Functions of the app that refuse a caller: `demand`, or `access.demand` for only that one. */
  checks: string[];
}

const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*$/u;

function wrong(what: string): Error {
  return new Error(
    `${SETTINGS_FILE}: ${what}. It looks like { "checks": ["requireMember", "access.demand"] }.`,
  );
}

function namesOf(checks: unknown): string[] {
  if (checks === undefined) return [];
  if (!Array.isArray(checks)) throw wrong('"checks" must be a list of names of functions');
  const bad = checks.find((name) => typeof name !== 'string' || !NAME.test(name));
  if (bad !== undefined)
    throw wrong(`${JSON.stringify(bad)} in "checks" is not the name of a function, without ()`);
  return [...new Set(checks as string[])];
}

/**
 * Reads the settings of the app at `root`; the defaults when it has none.
 * Throws on anything it does not know: a misspelled option that is passed over
 * would leave the map as it was, and nobody would learn why.
 */
export function readSettings(root: string): ForgeSettings {
  const file = join(root, SETTINGS_FILE);
  if (!existsSync(file)) return { checks: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw wrong('it is not valid JSON');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw wrong('it must hold an object');
  const unknown = Object.keys(raw).find((key) => key !== 'checks');
  if (unknown !== undefined) throw wrong(`unknown option ${JSON.stringify(unknown)}`);
  return { checks: namesOf((raw as { checks?: unknown }).checks) };
}
