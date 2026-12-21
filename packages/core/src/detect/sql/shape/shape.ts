import { readings, type SqlCheckOptions, type SqlDialect } from '../inject.ts';
import { collapseLists } from './collapse.ts';
import { partsOf } from './parts.ts';
import { writeShape } from './write.ts';

/**
 * The query with its data taken out: every literal and placeholder is `?`,
 * a list of values is `(?)`, repeated rows of an insert are one row, and
 * comments, case and spacing are normalised. Names stay. The same line of
 * code always gives the same shape, so a shape nobody wrote is a query
 * somebody else wrote.
 *
 * It does not show more values in a list, more rows in an insert, or an
 * attack that comments out the end of the query after writing it again.
 *
 * Undefined when the query cannot be read: a string or comment that is not
 * closed, a character SQL has no use for, or a Postgres query whose
 * backslashes read two ways while `backslashEscapes` is not given.
 */
export function queryShape(
  sql: string,
  dialect: SqlDialect = 'postgres',
  options: Omit<SqlCheckOptions, 'dialect'> = {},
): string | undefined {
  let shape: string | undefined;
  for (const tokens of readings(sql, { ...options, dialect })) {
    const parts = partsOf(sql, tokens, dialect);
    if (!parts) return undefined;
    const read = writeShape(collapseLists(parts));
    if (shape !== undefined && shape !== read) return undefined;
    shape = read;
  }
  return shape;
}
