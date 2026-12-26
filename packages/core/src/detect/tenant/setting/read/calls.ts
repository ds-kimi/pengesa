import { groupEnd, splitTop } from '../../lex/groups.ts';
import type { Lexeme } from '../../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../../lex/scope.ts';
import { storedRefs } from '../../tables/stored.ts';
import type { Change } from '../state.ts';
import { BUILT_IN, NOT_CALLS } from './builtins.ts';
import { type Sent, textOf } from './value.ts';

// With one of these, the list after SELECT may run for no row.
const MAY_SKIP = 'from where group having limit offset fetch union intersect except order'.split(
  ' ',
);
const YES = /^(t|true|on|yes|1)$/i;
const NO = /^(f|false|off|no|0)$/i;
/** Something ran that can set anything, here or for the session. */
const ANYTHING: Change = { kind: 'set', value: undefined, local: undefined, maybe: false };

/** True for a list of plain expressions that is worked out once, from left to right. */
function runsOnce(lexemes: readonly Lexeme[]): boolean {
  if (!isWord(lexemes[0], 'select')) return false;
  return splitTop(lexemes, (l) => MAY_SKIP.some((word) => isWord(l, word))).length === 1;
}

/** The index of each `set_config(` of Postgres itself, not one of the app's in a schema. */
function setConfigs(lexemes: readonly Lexeme[]): number[] {
  return lexemes.flatMap((l, i) => {
    if (l.text !== 'set_config' || !isName(l) || !isPunct(lexemes[i + 1], '(')) return [];
    const own = !isPunct(lexemes[i - 1], '.') || lexemes[i - 2]?.text === 'pg_catalog';
    return own ? [i] : [];
  });
}

/** The changes `set_config(name, value, is_local)` makes to `setting`, in a statement. */
export function configChanges(sent: Sent, lexemes: readonly Lexeme[], setting: string): Change[] {
  const calls = setConfigs(lexemes);
  // Every query of the app comes here, and nearly none has one.
  if (!calls.length) return [];
  const once = runsOnce(lexemes);
  const items = splitTop(lexemes.slice(1), (l) => isPunct(l, ','));
  // The first piece of each item of the list: a call elsewhere may be skipped, as in a CASE.
  const starts = new Set(items.map(([first]) => first));
  return calls.flatMap((i): Change[] => {
    const args = splitTop(lexemes.slice(i + 2, groupEnd(lexemes, i + 1)), (l) => isPunct(l, ','));
    const [name = [], value = [], local = []] = args;
    const names = textOf(sent, name);
    if (typeof names === 'string' && names.toLowerCase() !== setting) return [];
    const first = isPunct(lexemes[i - 1], '.') ? lexemes[i - 2] : lexemes[i];
    const maybe = !once || !first || !starts.has(first) || names === undefined;
    const is = textOf(sent, local);
    const unread = is === undefined || (is !== null && !YES.test(is) && !NO.test(is));
    const isLocal = unread ? undefined : is !== null && YES.test(is);
    const text = textOf(sent, value);
    return [{ kind: 'set', value: text === '' ? null : text, local: isLocal, maybe }];
  });
}

/** True for `name(` where the name is not one of Postgres, of SQL, of a type or of an alias. */
function isAppCall(lexemes: readonly Lexeme[], i: number): boolean {
  const lexeme = lexemes[i];
  const before = lexemes[i - 1];
  if (!lexeme || !isName(lexeme) || !isPunct(lexemes[i + 1], '(')) return false;
  if (isPunct(before, '.')) return lexemes[i - 2]?.text !== 'pg_catalog';
  if (isPunct(before, ':') || isPunct(before, ')') || isWord(before, 'as')) return false;
  // `WITH login (id) AS (...)` names a query.
  const end = groupEnd(lexemes, i + 1);
  const isQuery = isWord(lexemes[end + 1], 'as') && lexemes[end + 2]?.kind !== 'name';
  if (isQuery && ['(', 'not', 'materialized'].includes(lexemes[end + 2]?.text ?? '')) return false;
  return !BUILT_IN.test(lexeme.text) && !(lexeme.kind === 'word' && NOT_CALLS.has(lexeme.text));
}

/**
 * What the code of the app may have set, where nobody can read it: a DO block,
 * a prepared statement, a procedure, or a function called on its own, `SELECT
 * login($1)`. Of the last two, most do something else, `SELECT take_ticket()`,
 * so a value given before is kept as a likely one. A function called in a
 * query on a table is taken for a plain one (docs/limits.md).
 */
export function hiddenChanges(lexemes: readonly Lexeme[]): Change[] {
  const [first] = lexemes;
  if (['do', 'execute'].some((word) => isWord(first, word))) return [ANYTHING];
  if (isWord(first, 'call')) return [{ kind: 'called' }];
  if (isWord(first, 'update') && lexemes.some(({ text }) => text === 'pg_settings'))
    return [ANYTHING];
  if (!['select', 'with', 'values', 'explain'].some((word) => isWord(first, word))) return [];
  const calls = lexemes.some((_, i) => isAppCall(lexemes, i));
  return calls && !storedRefs(lexemes).length ? [{ kind: 'called' }] : [];
}
