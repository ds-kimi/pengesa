import { isListed, type ResolvedTenant, type TableRef, type TenantProblem } from '@pengesa/core';
import type { Facts, TableFacts } from '../ask/catalog.ts';
import type { Database } from '../note/database.ts';

export interface Problem extends TenantProblem {
  /** The SQL that repairs it, when a line of SQL does. */
  repair: string | undefined;
}

/** Views that read views, to this depth. */
const DEPTH = 10;

// A catalog can hold thousands of tables, and each query looks for its own.
const byName = new WeakMap<Facts, Map<string, TableFacts[]>>();

function tablesNamed(facts: Facts, name: string): readonly TableFacts[] {
  let names = byName.get(facts);
  if (!names) {
    names = new Map();
    for (const table of facts.tables) {
      const same = names.get(table.name);
      if (same) same.push(table);
      else names.set(table.name, [table]);
    }
    byName.set(facts, names);
  }
  return names.get(name) ?? [];
}

/** The table or view a query names. Undefined when it is not there, or could be one of several. */
export function factsOf(
  { facts, switchesPath }: Database,
  { name, path }: TableRef,
): TableFacts | undefined {
  const named = facts ? tablesNamed(facts, name) : [];
  const found =
    path === name
      ? named.filter(({ visible }) => visible || switchesPath)
      : named.filter((table) => `.${path}`.endsWith(`.${table.schema}.${name}`));
  return found.length === 1 ? found[0] : undefined;
}

/** Why the role itself is not held by any policy. */
export function roleProblem({ facts, switchesRole }: Database): Problem | undefined {
  if (!facts || switchesRole || !(facts.superuser || facts.bypass)) return undefined;
  const why = facts.superuser ? 'is a superuser' : 'has BYPASSRLS';
  const repair = facts.superuser
    ? undefined
    : `ALTER ROLE "${facts.role.replaceAll('"', '""')}" NOBYPASSRLS;`;
  const reason = `the role of the app ${why}, and row-level security does not hold it`;
  return { sure: true, reason, repair };
}

/** The first table a view reads past its row-level security, or undefined. */
function looseIn(
  database: Database,
  view: TableFacts,
  tenant: ResolvedTenant,
  depth = 0,
): string | undefined {
  if (depth > DEPTH) return undefined;
  return view.loose.find((path) => {
    const name = path.slice(path.indexOf('.') + 1);
    const ref = { name, path, alias: undefined, at: 0 };
    if (isListed(tenant.ignore, ref) || (tenant.tables && !isListed(tenant.tables, ref)))
      return false;
    const inner = factsOf(database, ref);
    return inner?.kind !== 'v' || looseIn(database, inner, tenant, depth + 1) !== undefined;
  });
}

/** A view that shows rows its reader has no right to, as far as its definition tells. */
export function viewProblem(
  database: Database,
  view: TableFacts,
  tenant: ResolvedTenant,
): Problem | undefined {
  // Whose rights a view reads with depends on the role.
  const loose = database.switchesRole ? undefined : looseIn(database, view, tenant);
  if (!loose) return undefined;
  return {
    sure: false,
    reason: `the view ${view.name} reads ${loose} with rights that row-level security does not hold`,
    repair: `ALTER VIEW ${view.sql} SET (security_invoker = true);`,
  };
}
