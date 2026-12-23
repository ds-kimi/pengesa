import { describe } from 'vitest';
import { startMysql } from '../../../../../tests/support/mysql.ts';
import { dockerAvailable } from '../../../../../tests/support/postgres.ts';
import { prismaSuite } from './support/suite.ts';

describe.skipIf(!dockerAvailable())('guard() on Prisma 6, MySQL', () => {
  prismaSuite({ prisma: 6, provider: 'mysql' }, () => startMysql(''));
});
