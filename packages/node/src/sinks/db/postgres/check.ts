import { templateValues } from '../../../tenant/values.ts';
import { checkSqlOn } from '../classes.ts';
import { queryText } from './text.ts';

// The backslash setting of the server is not read from this driver, so a
// query that holds a backslash is read both ways.
const postgresOptions = { dialect: 'postgres' } as const;

interface Sent {
  /** Empty for a batch, and for `sql.file()`, whose text is read later. */
  strings?: unknown;
  args?: unknown;
  /** The queries of `sql.batch([...])`, sent without starting each. */
  parts?: Sent[];
}

/** Checks a query, or every query of a batch. */
export function checkQuery(query: Sent): Error | undefined {
  for (const part of query.parts ?? [query]) {
    const text = queryText(part);
    const blocked =
      text === undefined
        ? undefined
        : checkSqlOn(query, text, postgresOptions, templateValues(part.args));
    if (blocked) return blocked;
  }
  return undefined;
}
