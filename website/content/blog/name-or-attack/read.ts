import { answer } from '../../../lib/check/answer.ts';
import { tokensOf } from '../../../lib/check/judge.ts';
import { writeQuery } from '../../../lib/check/query.ts';

/** The filter of the article: one line, of the kind that is written first. */
const SUSPECT = /'|--|;|\b(?:or|select|union|drop)\b/i;

export interface Thread {
  at: number;
  text: string;
  /** Whether any of it came from the visitor. */
  own: boolean;
}

/** What each of the two sees: the filter a text, the database a list of tokens. */
export function readBoth(value: string, doubled: boolean) {
  const setting = { way: doubled ? 'doubled' : 'pasted', dialect: 'postgres' } as const;
  const { sql, value: place = { start: 0, end: 0 } } = writeQuery(value, setting);
  const threads = tokensOf(sql, setting.dialect)
    .filter(({ kind }) => kind !== 'space')
    .map(
      ({ start, end }): Thread => ({
        at: start,
        text: sql.slice(start, end),
        own: end > place.start && start < place.end,
      }),
    );
  const found = SUSPECT.exec(value);
  const { reported } = answer(value, setting);
  return { threads, found: found?.[0], foundAt: found?.index ?? 0, reported };
}
