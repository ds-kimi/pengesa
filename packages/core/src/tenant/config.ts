import { isObject, isStringList, show } from '../config/values.ts';

interface Tables {
  /** Undefined: every table is checked. */
  tables: readonly string[] | undefined;
  ignore: readonly string[];
}

/** `tenant`, with table names lower-cased as the check compares them. */
export type ResolvedTenant = Tables &
  (
    | {
        /** As written: MongoDB field names are case-sensitive, SQL ones mostly not. */
        column: string;
        setting?: undefined;
      }
    | {
        /** The Postgres setting the policies read, lower-cased: Postgres ignores its case. */
        setting: string;
        column?: undefined;
      }
  );

const KEYS: ReadonlySet<string> = new Set(['column', 'setting', 'tables', 'ignore']);
const SHAPE =
  'tenant must be an object like { column: "tenant_id", tables: ["invoices"] } or { setting: "app.tenant_id" }';
// Postgres takes a setting of an app only with a dot in its name.
const SETTING = /^[a-z_][\w$]*(\.[a-z_][\w$]*)+$/i;

function readNames(raw: unknown, key: string, problems: string[]): string[] | undefined {
  if (raw === undefined) return undefined;
  if (isStringList(raw)) return raw.map((name) => name.toLowerCase());
  problems.push(`tenant.${key} must be a list of table names (got ${show(raw)})`);
  return undefined;
}

function readWay(
  { column, setting }: Record<string, unknown>,
  problems: string[],
): { column: string } | { setting: string } | undefined {
  if (column !== undefined && setting !== undefined) {
    problems.push(
      'tenant takes column or setting, not both: column when each query filters on the tenant, setting when the row-level security of Postgres does',
    );
    return undefined;
  }
  if (setting !== undefined) {
    if (typeof setting === 'string' && SETTING.test(setting))
      return { setting: setting.toLowerCase() };
    problems.push(
      `tenant.setting must be the name of a Postgres setting with a dot in it, such as "app.tenant_id" (got ${show(setting)})`,
    );
    return undefined;
  }
  if (typeof column === 'string' && /^[A-Za-z_][\w$]*$/.test(column)) return { column };
  problems.push(`tenant.column must be a column name (got ${show(column)})`);
  return undefined;
}

/**
 * Reads `tenant`: which column holds the tenant id, or which setting tells it
 * to the policies of Postgres, and which tables are checked. Undefined when
 * tenant isolation is not checked at all.
 */
export function readTenant(raw: unknown, problems: string[]): ResolvedTenant | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) {
    problems.push(SHAPE);
    return undefined;
  }
  for (const key of Object.keys(raw))
    if (!KEYS.has(key)) problems.push(`tenant: unknown option "${key}"`);
  const way = readWay(raw, problems);
  if (!way) return undefined;
  const tables = readNames(raw.tables, 'tables', problems);
  const ignore = readNames(raw.ignore, 'ignore', problems) ?? [];
  return { ...way, tables, ignore };
}
