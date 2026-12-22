import { queryShape, type SqlDialect } from '../../../detect/sql/index.ts';
import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, refuse, textsOf } from '../options.ts';

export interface OnlyQueriesOptions extends BuilderOptions {
  /** Every query the routes run: as written in the code, or as `queryShape` gives it. */
  shapes: readonly string[];
  /** Also hold the jobs that `routes` names (`'JOB /digest'`) to the list. */
  jobs?: boolean;
}

const DIALECTS: readonly SqlDialect[] = ['postgres', 'mysql', 'sqlite'];
// A driver sends these on its own, around the queries of the application.
const TRANSACTION =
  /^(?:begin|start transaction|commit|end|rollback|savepoint|release)(?: [\w ]+)?$/;

/**
 * The routes run these queries and no other. Finds an injection whatever
 * brought it in: a stored value, one split over several fields, a column
 * name put where another was expected. A query that cannot be read is
 * reported and never blocked; opening and closing a transaction passes.
 * Throws `PENGESA_CONFIG` for a query that no dialect can read.
 */
export function onlyQueries(options: OnlyQueriesOptions): Detector<'sql'> {
  const { id, jobs = false } = options;
  const given = textsOf(id, 'shapes', options.shapes);
  const readable = (text: string) => DIALECTS.some((dialect) => queryShape(text, dialect));
  const wrong = given.find((text) => !readable(text));
  if (wrong !== undefined) refuse(id, `this query cannot be read: ${wrong}`);
  const known = new Map<SqlDialect, ReadonlySet<string | undefined>>();
  const shapesIn = (dialect: SqlDialect) => {
    const shapes = known.get(dialect) ?? new Set(given.map((text) => queryShape(text, dialect)));
    known.set(dialect, shapes);
    return shapes;
  };
  return defineDetector({
    ...declared(options, 'A query the code does not hold is one somebody else wrote'),
    on: 'sql',
    jobs,
    check({ call: { shape, dialect } }) {
      if (shape === undefined) return { reason: 'a query that cannot be read', unsure: true };
      if (shapesIn(dialect).has(shape) || TRANSACTION.test(shape)) return undefined;
      return { reason: 'a query this route does not run', value: shape };
    },
  });
}
