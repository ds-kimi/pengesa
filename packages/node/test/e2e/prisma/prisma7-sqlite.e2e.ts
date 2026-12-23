import { describe } from 'vitest';
import { prismaSuite } from './support/suite.ts';

describe('guard() on Prisma 7, better-sqlite3', () => {
  prismaSuite({ prisma: 7, provider: 'sqlite', adapter: 'better-sqlite3' }, async () => ({
    url: '',
    stop() {},
  }));
});
