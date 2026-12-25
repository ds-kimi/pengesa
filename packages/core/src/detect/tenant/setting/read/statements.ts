import type { SqlDialect } from '../../../sql/inject.ts';
import { splitTop } from '../../lex/groups.ts';
import { type Lexeme, lexemesOf } from '../../lex/lexemes.ts';
import { isPunct, isWord } from '../../lex/scope.ts';
import type { Held } from '../held.ts';
import type { Change } from '../state.ts';
import { configChanges, hiddenChanges } from './calls.ts';
import { setChange, transactionChange } from './control.ts';
import type { Sent } from './value.ts';

const POSTGRES: SqlDialect = 'postgres';

export interface Statement {
  lexemes: readonly Lexeme[];
  /** In the order they happen. */
  changes: readonly Change[];
}

export interface SettingRead extends Sent {
  /** Lower-case name of the setting. */
  setting: string;
  /** What RESET brings back; null when absent. */
  initial?: Held;
  /** Whether the server reads `\'` in a plain string as a quote, when that is known. */
  backslashEscapes?: boolean | undefined;
}

function changesOf(read: SettingRead, lexemes: readonly Lexeme[]): Change[] {
  // A body written in SQL, `BEGIN ATOMIC ...; END`, or a `CASE` used as a name: not cut where it should be.
  if (lexemes.some((l) => isPunct(l, ';') || isWord(l, 'atomic'))) return [{ kind: 'lost' }];
  const { sql, setting, initial = null } = read;
  const one = transactionChange(sql, lexemes) ?? setChange(sql, lexemes, setting, initial);
  return one ? [one] : [...configChanges(read, lexemes, setting), ...hiddenChanges(lexemes)];
}

/**
 * What each statement of a text sent to Postgres does to one setting, and to
 * the transaction it may end with. What cannot be read gives an unknown
 * value, never a wrong one.
 */
export function readSetting(read: SettingRead): Statement[] {
  const lexemes = lexemesOf(read.sql, POSTGRES);
  if (read.backslashEscapes !== false && read.sql.includes("\\'"))
    return [{ lexemes, changes: [{ kind: 'lost' }] }];
  return splitTop(lexemes, (l) => isPunct(l, ';')).flatMap((own) =>
    own.length ? [{ lexemes: own, changes: changesOf(read, own) }] : [],
  );
}
