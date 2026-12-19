import mysql from 'mysql2/promise';
import { MYSQL_CONTEXTS } from './mysql-contexts.ts';
import type { Fingerprint, Oracle } from './oracle.ts';
import type { Subject } from './run.ts';

// What MySQL itself says about a query, without running it.
//
// STATEMENT_DIGEST_TEXT() parses one statement with the session's SQL mode
// and returns it normalised: constants become `?`, comments go, names are
// quoted. A value that stayed one literal leaves the text as it is with a
// harmless literal in its place. Two things the digest hides are known and
// set aside in the test: a list of constants is folded into `(...)`
// whatever its length, and a conditional comment for a newer server version
// is dropped like a plain comment.
// https://dev.mysql.com/doc/refman/8.4/en/encryption-functions.html#function_statement-digest-text

/** The digest is cut at this length by default; the padded payloads need more. */
export const MYSQL_ARGS: string[] = ['--max_digest_length=1048576'];

const DIGEST = 'SELECT STATEMENT_DIGEST_TEXT(?) AS digest';

async function fingerprint(connection: mysql.Connection, sql: string): Promise<Fingerprint> {
  try {
    // A server-side prepared statement: the driver's own escaping of the
    // parameter would depend on the SQL mode under test.
    const [rows] = await connection.execute(DIGEST, [sql]);
    return String((rows as { digest: string }[])[0]?.digest);
  } catch (error) {
    return `error:${(error as { code?: string }).code ?? 'unknown'}`;
  }
}

async function open(url: string, backslashEscapes: boolean): Promise<Oracle> {
  // The container's certificate is self-signed and the server is local.
  const connection = await mysql.createConnection({ uri: url, ssl: { rejectUnauthorized: false } });
  if (!backslashEscapes) {
    await connection.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',NO_BACKSLASH_ESCAPES')");
  }
  return { fingerprint: (sql) => fingerprint(connection, sql), close: () => connection.end() };
}

/** MySQL as a subject of the differential run. */
export function mysqlSubject(url: string): Subject {
  return {
    dialect: 'mysql',
    contexts: MYSQL_CONTEXTS,
    backslashDefault: true,
    open: (_session, escapes) => open(url, escapes),
  };
}
