import { getRuntime } from '../../runtime/runtime.ts';
import { hookLibsql } from './libsql/classes.ts';
import { hookMongodb } from './mongodb/classes.ts';
import { hookMysql } from './mysql/classes.ts';
import { hookMysql2 } from './mysql2/classes.ts';
import { hookNeon } from './neon/classes.ts';
import { hookPg } from './pg/auto.ts';
import { hookPostgres } from './postgres/classes.ts';
import { hookNodeSqlite } from './sqlite/builtin.ts';
import { hookSqlite } from './sqlite/classes.ts';
import { hookSqlite3 } from './sqlite3/classes.ts';

const DRIVERS = [
  hookPg,
  hookMysql2,
  hookMysql,
  hookSqlite,
  hookSqlite3,
  hookNodeSqlite,
  hookPostgres,
  hookMongodb,
  hookLibsql,
  hookNeon,
];

/**
 * Hooks every supported database driver the application at `root` has on
 * disk. Each driver is tried on its own: one that cannot be hooked is
 * reported and the others still are.
 */
export function hookDrivers(root: string = process.cwd()): void {
  for (const hook of DRIVERS) {
    try {
      hook(root);
    } catch (error) {
      getRuntime()?.onError(error);
    }
  }
}
