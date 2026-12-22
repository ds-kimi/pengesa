import { checkTenantSql } from '../../../detect/tenant/index.ts';
import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, refuse } from '../options.ts';

export interface OwnedByOptions extends BuilderOptions {
  table: string;
  /** The column of `table` that holds the id given to `setUser`. */
  column: string;
}

/**
 * Every query on `table` is limited to the current user, the one given to
 * `setUser`: `column = user` in the WHERE or ON clause of a SELECT, UPDATE
 * or DELETE, and in every row of an INSERT. A query made before `setUser`
 * was called is refused too, so leave the routes that are open to all out
 * of `routes`. One too complex to read (a subquery, a CTE, a set
 * operation) is reported and never blocked.
 */
export function ownedBy(options: OwnedByOptions): Detector<'sql'> {
  for (const name of ['table', 'column'] as const)
    if (typeof options[name] !== 'string' || !/^[^\s."`]+$/.test(options[name]))
      refuse(options.id, `${name} must be one name, without a schema or quotes`);
  const table = options.table.toLowerCase();
  const column = options.column.toLowerCase();
  return defineDetector({
    ...declared(options, `A row of ${table} is reached by somebody who does not own it`),
    on: 'sql',
    check({ call: { tables, text, dialect, values }, user }) {
      if (!tables.includes(table)) return undefined;
      if (user === undefined) return { reason: `${table} is used and no user is set (setUser)` };
      const limits = { tables: [table], column, tenant: user, who: 'user' };
      const problem = checkTenantSql(text, { ...limits, dialect, values });
      return problem && { reason: problem.reason, unsure: !problem.sure };
    },
  });
}
