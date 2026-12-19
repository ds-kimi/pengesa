import pg from 'pg';
import type { QueryContext } from './contexts.ts';

// What Postgres itself says about a query, without running it.
//
// EXPLAIN plans a statement and never executes it, and the extended protocol
// refuses more than one statement per message. While planning, the server
// computes a query identifier from the analysed tree, constants left out, and
// pg_stat_statements stores the text with every constant replaced by `$n`,
// using the positions its own scanner gave them. Identifier plus normalised
// text is the fingerprint: a value that stayed one literal leaves both as
// they are with a harmless literal in its place. A value that adds a clause,
// a comment, a pair of parentheses or a syntax error changes one of them.

export type Fingerprint = string;

export interface Oracle {
  fingerprint(sql: string): Promise<Fingerprint>;
  close(): Promise<void>;
}

/** Server settings the oracle needs; pass them to the server at start. */
export const SERVER_ARGS: string[] = [
  'shared_preload_libraries=pg_stat_statements',
  'pg_stat_statements.track=all',
  'pg_stat_statements.track_planning=on',
  'compute_query_id=on',
].flatMap((setting) => ['-c', setting]);

const EXPLAIN = 'EXPLAIN ';
const OWN = '(SELECT oid FROM pg_roles WHERE rolname = current_user)';
const RESET = `SELECT pg_stat_statements_reset(${OWN})`;
const READ = `SELECT queryid, query FROM pg_stat_statements WHERE NOT toplevel AND userid = ${OWN}`;

interface Stored {
  queryid: string;
  query: string;
}

/**
 * The three steps are queued together so they travel in one round trip; the
 * session has its own role, so its statistics are its own.
 */
async function fingerprint(client: pg.Client, sql: string): Promise<Fingerprint> {
  const reset = client.query(RESET);
  // `queryMode` is newer than the published typings of the driver.
  const config = { text: EXPLAIN + sql, queryMode: 'extended' } as pg.QueryConfig;
  const explained = client
    .query(config)
    .then(() => undefined)
    .catch((error: { code?: string }) => `error:${error.code ?? 'unknown'}`);
  const read = client.query<Stored>(READ);
  await reset;
  const failed = await explained;
  const stored = (await read).rows;
  if (failed) return failed;
  const entry = stored[0];
  if (stored.length !== 1 || !entry) return `error:entries-${stored.length}`;
  return `${entry.queryid} ${entry.query.slice(EXPLAIN.length)}`;
}

/** Opens one session, under a role of its own, that fingerprints queries. */
export async function openOracle(
  url: string,
  role: string,
  backslashEscapes: boolean,
): Promise<Oracle> {
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE ROLE ${role} SUPERUSER LOGIN PASSWORD 'pw'`);
  await admin.end();
  const target = new URL(url);
  target.username = role;
  const client = new pg.Client({ connectionString: target.href });
  await client.connect();
  await client.query(`
    SET statement_timeout = '2s';
    SET escape_string_warning = off;
    SET standard_conforming_strings = ${backslashEscapes ? 'off' : 'on'};
  `);
  return { fingerprint: (sql) => fingerprint(client, sql), close: () => client.end() };
}

/** Stands in for the value in a baseline query; no payload contains it. */
export const MARKER = 'zqxjkvbp';

/**
 * Fingerprints of the context with each harmless literal. In a comment or a
 * quoted name the literal stays visible in the normalised text, which is why
 * `unchanged` puts the text the application really wrote in its place.
 */
export async function baselineFingerprints(
  oracle: Oracle,
  context: QueryContext,
): Promise<Fingerprint[]> {
  const prints: Fingerprint[] = [];
  for (const literal of context.baselines) {
    const print = await oracle.fingerprint(context.template(literal));
    if (print.startsWith('error:')) {
      throw new Error(`baseline ${literal} of ${context.id} did not plan: ${print}`);
    }
    prints.push(print);
  }
  return prints;
}

/** True when the engine read the query exactly as it reads a baseline. */
export function unchanged(print: Fingerprint, baselines: Fingerprint[], written: string): boolean {
  return baselines.some((baseline) => baseline.replaceAll(MARKER, () => written) === print);
}

/**
 * The scanner refused an escape sequence inside a string (`\U` followed by
 * something that is not a code point). The query does not run and nothing
 * left the string, so this is neither a change of structure nor a pass.
 */
export const REJECTED_ESCAPE: Fingerprint = 'error:22025';

const LONE = ['1', '1.5', '99999999999', `'${MARKER}'`].map((literal) => `SELECT ${literal}`);
const ALIAS = `SELECT id AS ${MARKER} FROM users`;

/**
 * Asks the engine whether `value`, on its own, is one constant or one name.
 * Such a value put where a constant was expected fails on its type or on a
 * missing column, which the fingerprint reports as a change; it still added
 * no syntax.
 */
export async function isOneToken(oracle: Oracle, value: string): Promise<boolean> {
  const constants = await Promise.all(LONE.map((sql) => oracle.fingerprint(sql)));
  if (constants.includes(await oracle.fingerprint(`SELECT ${value}`))) return true;
  const alias = await oracle.fingerprint(ALIAS);
  const named = await oracle.fingerprint(ALIAS.replace(MARKER, () => value));
  return named === alias.replaceAll(MARKER, () => value);
}
