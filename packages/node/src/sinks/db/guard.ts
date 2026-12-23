import { getRuntime } from '../../runtime/runtime.ts';
import { guardLibsql, isLibsql } from './libsql/classes.ts';
import { guardMongodb, isMongodb } from './mongodb/classes.ts';
import { guardMysql } from './mysql/classes.ts';
import { isMysql } from './mysql/shape.ts';
import { guardMysql2 } from './mysql2/classes.ts';
import { coreOf, isMysql2 } from './mysql2/shape.ts';
import { guardNeonHttp, isNeonHttp } from './neon/classes.ts';
import { guardPg, isPg } from './pg/guard.ts';
import { guardPostgres, isPostgres } from './postgres/classes.ts';
import { guardPrisma, isPrisma } from './prisma/client.ts';
import { guardSqlite, isSqlite } from './sqlite/classes.ts';
import { guardSqlite3, isSqlite3 } from './sqlite3/classes.ts';

// Tried in this order: each test is true only for its own driver as long as
// the ones before it said no (`pg` and `mysql2` both have `query`).
const KINDS: ReadonlyArray<[(db: object) => boolean, (db: object) => void]> = [
  [isPrisma, guardPrisma],
  [isNeonHttp, guardNeonHttp],
  [isPostgres, guardPostgres],
  [isLibsql, guardLibsql],
  [isMongodb, guardMongodb],
  [isSqlite3, guardSqlite3],
  [isSqlite, guardSqlite],
  [isMysql, guardMysql],
  [isMysql2, guardMysql2],
  [isPg, guardPg],
];

const UNSUPPORTED =
  'guard(): unsupported object. Expected a client, pool or database of pg, mysql, ' +
  'mysql2, better-sqlite3, sqlite3, postgres, @libsql/client, @neondatabase/serverless or mongodb, or a Prisma client; with another ORM, guard the client you give it.';

const LOOKALIKE =
  'guard(): this object has a query() like pg or mysql2, and is of another library. Only its own ' +
  'query() is checked, in the dialect of the one it looks like: not its other methods, nor the ' +
  'connections and transactions it opens.';

/** True for what is taken for `mysql2` or `pg` by its `query` alone: a `mariadb` pool, PGlite, Sequelize. */
function isLookalike(db: object): boolean {
  const { connect, batch } = coreOf(db) as Record<string, unknown>;
  return typeof batch === 'function' || (!isMysql2(db) && typeof connect !== 'function');
}

function guardOne(db: object): void {
  // Drizzle keeps the client it was built on in `$client`.
  for (const target of [(db as { $client?: unknown }).$client, db]) {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) continue;
    const kind = KINDS.find(([is]) => is(target));
    if (kind) {
      kind[1](target);
      const byQuery = kind[0] === isMysql2 || kind[0] === isPg;
      if (byQuery && isLookalike(target)) throw new Error(LOOKALIKE);
      return;
    }
  }
  throw new Error(UNSUPPORTED);
}

/**
 * Protects a database client: `const db = guard(new Pool(...))`. Every
 * query sent through it, or through any object of the same driver class, is
 * checked first. It works whatever the bundler did with the driver, which
 * the automatic hooks cannot promise, and returns the same object so types
 * are unchanged. With mode `off` the object is left untouched. Never
 * throws: an object it does not know is reported and returned as it is, and
 * one that only looks like a driver is reported as checked in part.
 *
 * Supported: `pg` (`Pool`, `Client`), `mysql` (connection, pool, cluster),
 * `mysql2` (connection, pool, either API), `better-sqlite3`, `sqlite3`,
 * `node:sqlite`, `@libsql/client` (client), `@neondatabase/serverless`
 * (`Pool`, `Client`, the `sql` of `neon()`), postgres.js (`sql`), `mongodb`
 * (`MongoClient`, `Db`, `Collection`), and a `PrismaClient`, whose raw
 * queries are checked with or without a driver adapter.
 */
export function guard<T extends object>(db: T): T {
  const runtime = getRuntime();
  if (runtime?.config.mode === 'off') return db;
  try {
    guardOne(db);
  } catch (error) {
    const report = runtime?.onError ?? ((e: unknown) => console.error('[pengesa]', e));
    report(error);
  }
  return db;
}
