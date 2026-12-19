import { startMysql } from '../../../../tests/support/mysql.ts';
import { dockerAvailable } from '../../../../tests/support/postgres.ts';
import type { Case } from './compare.ts';
import { MYSQL_SCHEMA } from './mysql-contexts.ts';
import { MYSQL_ARGS, mysqlSubject } from './mysql-oracle.ts';
import { describeDifferential } from './suite.ts';

const BARE = new Set(['number', 'in-list', 'bare-text', 'limit']);

/**
 * Blocks the digest cannot confirm, for the reasons given in
 * `mysql-oracle.ts`: the value added a comment after a constant, added
 * elements to a list of constants, ended a block comment and opened
 * another, or turned a comment into a conditional one that this server does
 * not run (MariaDB's `M!`, or a version number above its own).
 */
function explained(c: Case): boolean {
  if (BARE.has(c.context) && /\/\*|#|--/.test(c.value)) return true;
  if (c.context === 'in-list' && c.value.includes(',')) return true;
  if (!c.context.startsWith('block-comment')) return false;
  return c.value.includes('*/') || /^(?:M!|!\d{5,6})/.test(c.value);
}

describeDifferential('mysql', {
  unavailable: dockerAvailable() ? undefined : 'needs Docker',
  async start() {
    const db = await startMysql(MYSQL_SCHEMA, MYSQL_ARGS);
    return { subject: mysqlSubject(db.url), stop: db.stop };
  },
  explained,
});
