import { describe } from 'vitest';
import { prismaSuite } from './support/suite.ts';

describe('guard() on Prisma 5, SQLite', () => {
  prismaSuite({ prisma: 5, provider: 'sqlite' }, async () => ({ url: '', stop() {} }));
});
