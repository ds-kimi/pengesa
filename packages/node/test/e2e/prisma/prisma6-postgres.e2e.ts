import { describe } from 'vitest';
import { dockerAvailable, startPostgres } from '../../../../../tests/support/postgres.ts';
import { prismaSuite } from './support/suite.ts';

describe.skipIf(!dockerAvailable())('guard() on Prisma 6, Postgres', () => {
  prismaSuite({ prisma: 6, provider: 'postgresql' }, () => startPostgres(''));
});
