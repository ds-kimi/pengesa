import { isObject, isStringList, show } from '../config/values.ts';

/** `tenant`, with table names lower-cased as the check compares them. */
export interface ResolvedTenant {
  /** As written: MongoDB field names are case-sensitive, SQL ones mostly not. */
  column: string;
  /** Undefined: every table is checked. */
  tables: readonly string[] | undefined;
  ignore: readonly string[];
}

const KEYS: ReadonlySet<string> = new Set(['column', 'tables', 'ignore']);
const SHAPE = 'tenant must be an object like { column: "tenant_id", tables: ["invoices"] }';

function readNames(raw: unknown, key: string, problems: string[]): string[] | undefined {
  if (raw === undefined) return undefined;
  if (isStringList(raw)) return raw.map((name) => name.toLowerCase());
  problems.push(`tenant.${key} must be a list of table names (got ${show(raw)})`);
  return undefined;
}

/**
 * Reads `tenant`: which column holds the tenant id, and which tables are
 * checked. Undefined when tenant isolation is not checked at all.
 */
export function readTenant(raw: unknown, problems: string[]): ResolvedTenant | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) {
    problems.push(SHAPE);
    return undefined;
  }
  for (const key of Object.keys(raw))
    if (!KEYS.has(key)) problems.push(`tenant: unknown option "${key}"`);
  const { column } = raw;
  if (typeof column !== 'string' || !/^[A-Za-z_][\w$]*$/.test(column)) {
    problems.push(`tenant.column must be a column name (got ${show(column)})`);
    return undefined;
  }
  const tables = readNames(raw.tables, 'tables', problems);
  const ignore = readNames(raw.ignore, 'ignore', problems) ?? [];
  return { column, tables, ignore };
}
