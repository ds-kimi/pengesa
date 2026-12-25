import type { ResolvedTenant } from '@pengesa/core';
import type { TableFacts } from '../ask/catalog.ts';
import type { Database } from '../note/database.ts';
import { type Problem, viewProblem } from './problems.ts';

const sure = (reason: string, repair: string): Problem => ({ sure: true, reason, repair });
const unsure = (reason: string): Problem => ({ sure: false, reason, repair: undefined });

/** What leaves the rows of a table open to every tenant, or undefined. */
export function tableProblem(
  database: Database,
  table: TableFacts,
  tenant: ResolvedTenant,
): Problem | undefined {
  const { name, sql, kind } = table;
  const { switchesRole } = database;
  if (kind === 'v') return viewProblem(database, table, tenant);
  if (kind === 'm')
    return unsure(`${name} is a materialized view, which has no row-level security`);
  if (kind === 'f') return unsure(`${name} is a foreign table, which has no row-level security`);
  if (!table.enabled)
    return sure(
      `row-level security is off on ${name}`,
      `ALTER TABLE ${sql} ENABLE ROW LEVEL SECURITY;`,
    );
  if (table.owned && !table.forced && !switchesRole)
    return sure(
      `the role of the app owns ${name}, and its row-level security is not forced`,
      `ALTER TABLE ${sql} FORCE ROW LEVEL SECURITY;`,
    );
  if (table.open && !switchesRole)
    return unsure(`a policy of ${name} shows every row: USING (true)`);
  // With no policy at all, Postgres shows no row.
  if (table.policies && !table.reads) return unsure(`no policy of ${name} reads ${tenant.setting}`);
  return undefined;
}
