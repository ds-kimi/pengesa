/** What the catalog says of a table or a view, for the role that asked. */
export interface TableFacts {
  schema: string;
  name: string;
  /** Its name as SQL writes it, with the quotes it needs. */
  sql: string;
  /** A query that gives no schema finds this one. */
  visible: boolean;
  /** `relkind`: r and p are tables, v a view, m a materialized view, f a foreign table. */
  kind: string;
  enabled: boolean;
  forced: boolean;
  /** The role has the rights of the owner, whom only FORCE holds. */
  owned: boolean;
  /** Has a policy at all: with none, Postgres shows no row. */
  policies: boolean;
  /** A policy reads the setting, or may do so through a function or another table. */
  reads: boolean;
  /** A policy for this role is `USING (true)`, with no restrictive one that reads the setting. */
  open: boolean;
  /** Of a view: what it reads that its rows are not protected in, as `schema.name`. */
  loose: readonly string[];
}

export interface Facts {
  role: string;
  superuser: boolean;
  bypass: boolean;
  tables: readonly TableFacts[];
}

/** More tables than this are left out: a query on one of those is not verified. */
const MOST = 10_000;

/**
 * Reads the catalog and changes nothing. Both limits end with it, because the
 * server runs one text as one transaction. A migration that holds a table is
 * not waited for.
 */
const QUERY = `
SET LOCAL lock_timeout = '250ms'; SET LOCAL statement_timeout = '1500ms';
WITH me AS (
  SELECT oid, rolname, rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user
), written AS (
  SELECT p.*, pg_catalog.pg_get_expr(p.polqual, p.polrelid) AS shown,
    lower(concat(pg_catalog.pg_get_expr(p.polqual, p.polrelid), ' ',
      pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid))) AS body
  FROM pg_catalog.pg_policy p
), policy AS (
  SELECT w.polrelid, w.polpermissive,
    w.polpermissive AND w.polcmd IN ('r', '*') AND w.shown = 'true' AND EXISTS (
      SELECT FROM unnest(w.polroles) r, me
      WHERE r = 0 OR pg_catalog.pg_has_role(me.oid, r, 'USAGE')) AS opens,
    strpos(w.body, '''<setting>''') > 0 OR w.body ~ 'current_setting\\([^'']' OR EXISTS (
      SELECT FROM pg_catalog.pg_depend d
      WHERE d.classid = 'pg_catalog.pg_policy'::regclass AND d.objid = w.oid
        AND (d.refclassid = 'pg_catalog.pg_proc'::regclass
          OR (d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjid <> w.polrelid))) AS reads
  FROM written w
), policies AS (
  SELECT polrelid, bool_or(reads) AS reads,
    bool_or(opens) AND NOT bool_or(reads AND NOT polpermissive) AS opens
  FROM policy GROUP BY polrelid
), rel AS (
  SELECT c.oid, c.relname, n.nspname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relowner,
    CASE WHEN EXISTS (SELECT FROM unnest(c.reloptions) o WHERE o ~* '^security_invoker=(t|y|on|1)')
      THEN me.oid ELSE c.relowner END AS reader
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace, me
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND c.relpersistence <> 't'
    AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_toast'
), loose AS (
  SELECT v.oid, json_agg(DISTINCT lower(t.nspname || '.' || t.relname)) AS names
  FROM rel v
  JOIN pg_catalog.pg_rewrite w ON w.ev_class = v.oid
  JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_rewrite'::regclass AND d.objid = w.oid
    AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjid <> v.oid
  JOIN rel t ON t.oid = d.refobjid
  JOIN pg_catalog.pg_roles r ON r.oid = v.reader
  WHERE v.relkind = 'v' AND (t.relkind NOT IN ('r', 'p') OR NOT t.relrowsecurity
    OR r.rolsuper OR r.rolbypassrls
    OR (NOT t.relforcerowsecurity AND pg_catalog.pg_has_role(v.reader, t.relowner, 'USAGE')))
  GROUP BY v.oid
), shown AS (
  SELECT json_build_object('schema', lower(rel.nspname), 'name', lower(rel.relname),
    'sql', format('%I.%I', rel.nspname, rel.relname),
    'visible', pg_catalog.pg_table_is_visible(rel.oid), 'kind', rel.relkind,
    'enabled', rel.relrowsecurity, 'forced', rel.relforcerowsecurity,
    'owned', pg_catalog.pg_has_role(me.oid, rel.relowner, 'USAGE'),
    'policies', p.polrelid IS NOT NULL, 'reads', coalesce(p.reads, false),
    'open', coalesce(p.opens, false), 'loose', coalesce(l.names, '[]'::json)) AS one
  FROM rel LEFT JOIN policies p ON p.polrelid = rel.oid LEFT JOIN loose l ON l.oid = rel.oid, me
  LIMIT ${MOST}
)
SELECT json_build_object('role', me.rolname, 'superuser', me.rolsuper, 'bypass', me.rolbypassrls,
  'tables', (SELECT coalesce(json_agg(one), '[]'::json) FROM shown))::text AS pengesa FROM me`;

/**
 * The one query pengesa sends. `setting` was checked when the configuration was
 * read: letters, digits, `_`, `$` and dots.
 */
export const catalogQuery = (setting: string): string => QUERY.replace('<setting>', () => setting);
