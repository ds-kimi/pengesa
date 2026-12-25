import { describe } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../../tests/support/postgres.ts';
import { prismaSuite } from './support/suite.ts';

describe.skipIf(!postgresAvailable())('guard() on Prisma 7, pg', () => {
  prismaSuite({ prisma: 7, provider: 'postgresql', adapter: 'pg' }, () => startPostgres(''));
});
