import { readSetting, type SettingRead, type Statement } from '@pengesa/core';

interface Kept {
  read: SettingRead;
  statements: readonly Statement[];
}

/** Texts kept: an application sends the same ones again, with other values. */
const MOST = 200;
/** One that is longer takes too much memory once read. */
const LONGEST = 2_000;

const texts = new Map<string, Kept>();

const isSame = (a: SettingRead, b: SettingRead): boolean =>
  a.setting === b.setting && a.initial === b.initial && a.backslashEscapes === b.backslashEscapes;

/**
 * `readSetting`, which reads a text again only when it has to. What it does
 * to the setting depends on the values bound to it in `set_config` alone: such
 * a text is never kept.
 */
export function readText(read: SettingRead): readonly Statement[] {
  const { sql } = read;
  const known = texts.get(sql);
  if (known && isSame(known.read, read)) return known.statements;
  const statements = readSetting(read);
  const bound = statements.some(({ lexemes }) => lexemes.some((l) => l.text === 'set_config'));
  if (bound || sql.length > LONGEST) return statements;
  const [oldest] = texts.size < MOST ? [] : texts.keys();
  if (oldest !== undefined) texts.delete(oldest);
  texts.set(sql, { read: { ...read, values: undefined }, statements });
  return statements;
}
