import { describe } from 'vitest';
import { prismaSuite } from './support/suite.ts';

describe('guard() on Prisma 6, SQLite', () => {
  prismaSuite({ prisma: 6, provider: 'sqlite' }, async () => ({ url: '', stop() {} }));
});
