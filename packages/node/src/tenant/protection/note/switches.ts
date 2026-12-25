import type { QueryValues, Statement } from '@pengesa/core';
import type { Database } from './database.ts';

const ROLES = new Set(['role', 'authorization', 'session_authorization']);
const PATHS = new Set(['search_path', 'schema']);
const IN_BLOCK =
  /\bset\s+(?:local\s+|session\s+)?(role|authorization|session_authorization|search_path|schema)\b/gi;

/** The settings of the server a statement gives a value to, among those that matter here. */
function changed({ lexemes }: Statement, values: QueryValues): string[] {
  const first = lexemes[0]?.text;
  if (first === 'set') {
    const next = lexemes.slice(1).find(({ text }) => text !== 'local' && text !== 'session');
    return next ? [next.text] : [];
  }
  // The body of a block is one string here.
  if (first === 'do')
    return lexemes.flatMap(({ text }) => [...text.matchAll(IN_BLOCK)].map(([, name]) => `${name}`));
  if (!lexemes.some(({ text }) => text === 'set_config')) return [];
  // The name may be a value: `set_config($1, $2, true)`.
  const written = lexemes.filter(({ kind }) => kind === 'value').map(({ text }) => text);
  return [...written, ...Object.values(values ?? {})].filter((text) => typeof text === 'string');
}

/** Notes that the application changes its role or its search path on a connection. */
export function noteSwitches(
  database: Database,
  statements: readonly Statement[],
  values: QueryValues,
): void {
  if (database.switchesRole && database.switchesPath) return;
  for (const statement of statements)
    for (const name of changed(statement, values)) {
      database.switchesRole ||= ROLES.has(name.toLowerCase());
      database.switchesPath ||= PATHS.has(name.toLowerCase());
    }
}
