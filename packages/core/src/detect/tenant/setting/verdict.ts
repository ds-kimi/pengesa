import type { TenantProblem } from '../insert/insert.ts';
import type { Lexeme } from '../lex/lexemes.ts';
import { isPunct, isWord } from '../lex/scope.ts';
import { isListed, type TableRef } from '../tables/name.ts';
import { storedRefs } from '../tables/stored.ts';
import { worst } from '../worst.ts';
import { type Held, type SettingState, textIn } from './held.ts';
import type { Statement } from './read/statements.ts';
import type { Ran } from './run.ts';

/** Why a setting that was given a value holds nothing now. */
export type Lapse = 'ended' | 'alone' | undefined;

/** What the check of one text against the setting needs to know. */
export interface SettingCheck {
  setting: string;
  /** The tenant of the request, set with `setTenant`. */
  tenant: string;
  /** Lower-case names of the tables to check; every table when absent. */
  tables?: readonly string[] | undefined;
  /** Lower-case names of tables never checked. */
  ignore?: readonly string[] | undefined;
  lapse?: Lapse;
}

// The policies of a table are for these. COPY FROM, TRUNCATE and the like are refused or skip them.
const READS = 'select insert update delete merge with values table declare'.split(' ');
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LAPSES = {
  ended: ': it was set for a transaction that has ended',
  alone: ': it was set for one transaction, with none open, so for that statement alone',
};

/** The tables of a statement that the row-level security of Postgres is asked to hold. */
export function checkedTables(
  lexemes: readonly Lexeme[],
  { tables, ignore }: Pick<SettingCheck, 'tables' | 'ignore'>,
): TableRef[] {
  const [first, second] = lexemes;
  const copies = isWord(first, 'copy') && isPunct(second, '(');
  if (!copies && !isPunct(first, '(') && !READS.some((word) => isWord(first, word))) return [];
  return storedRefs(lexemes).filter(
    (ref) =>
      (!tables || isListed(tables, ref)) &&
      !ignore?.some((entry) => `.${ref.path}`.endsWith(`.${entry}`)),
  );
}

/** A policy that casts to `uuid` reads both cases as one id. */
function isTenant(held: string, tenant: string): boolean {
  if (held === tenant) return true;
  return UUID.test(held) && held.toLowerCase() === tenant.toLowerCase();
}

/**
 * Checks that the setting holds the tenant of the request while each
 * statement that reads or writes a checked table runs. `during` is what it
 * holds then. A value that cannot be told is a problem that is not sure.
 */
export function checkSetting(
  statements: readonly Statement[],
  during: readonly Held[],
  check: SettingCheck,
): TenantProblem | undefined {
  const { setting, tenant, lapse } = check;
  return worst(
    statements.map(({ lexemes }, i) => {
      const held = during[i];
      const text = textIn(held);
      if (typeof text === 'string' && isTenant(text, tenant)) return undefined;
      const [table] = checkedTables(lexemes, check);
      if (!table) return undefined;
      const query = `the query on ${table.name}`;
      if (held !== null && typeof held !== 'string')
        return { sure: false, reason: `what ${setting} holds for ${query} cannot be told` };
      if (held !== null)
        return { sure: true, reason: `${setting} holds another tenant for ${query}` };
      const why = lapse ? LAPSES[lapse] : '';
      return { sure: true, reason: `${setting} is not set on this connection${why} (${query})` };
    }),
  );
}

/** Why the setting holds nothing after a text, for the reason of a later query. */
export function lapseAfter(
  before: SettingState,
  known: Lapse,
  statements: readonly Statement[],
  { after }: Ran,
): Lapse {
  if (after.now !== null) return undefined;
  const changes = statements.flatMap((statement) => statement.changes);
  const ends = changes.some(({ kind }) => ['commit', 'rollback', 'back'].includes(kind));
  const local = changes.some((c) => c.kind === 'set' && c.local === true && c.value !== null);
  if (ends && (local || before.now !== null)) return 'ended';
  if (local) return 'alone';
  return before.now === null ? known : undefined;
}
