import { describe, expect, test } from 'vitest';
import { checkTenantSql, type TenantSqlCheck } from '../src/index.ts';

// Cost of the tenant check for one query. It runs on every query of a
// request that called `setTenant`, after the injection check.

const DRIZZLE =
  'select "id", "tenant_id", "amount", "status" from "invoices" where ("invoices"."id" = $1 and "invoices"."tenant_id" = $2) limit $3';
const JOIN =
  'SELECT i.id, l.amount FROM invoices i JOIN lines l ON l.invoice_id = i.id AND l.tenant_id = $1 WHERE i.tenant_id = $1 AND i.status = $2 ORDER BY i.id';
const LONG_QUERY = `SELECT ${Array.from({ length: 120 }, (_, i) => `"t"."column_${i}"`).join(', ')} FROM "t" WHERE "t"."tenant_id" = $1`;

const check = (values: unknown[]): TenantSqlCheck => ({
  dialect: 'postgres',
  tenant: 't1',
  column: 'tenant_id',
  values,
});

// Same budget as a parameterised query at the injection check, on a
// laptop; a shared CI runner is held at three times it.
const RUNNER = process.env.CI ? 3 : 1;
const QUERY_BUDGET_MS = 0.05 * RUNNER;

describe('tenant check, one query', () => {
  test('a filtered ORM query stays within the budget', async ({ bench }) => {
    const result = await bench.compare(
      bench('Drizzle select filtered on the tenant', () => {
        checkTenantSql(DRIZZLE, check([1, 't1', 10]));
      }),
      bench('join, both tables filtered', () => {
        checkTenantSql(JOIN, check(['t1', 'open']));
      }),
      bench('2 kB query', () => {
        checkTenantSql(LONG_QUERY, check(['t1']));
      }),
    );
    const p99 = result.get('Drizzle select filtered on the tenant').latency.p99;
    expect(p99).toBeLessThan(QUERY_BUDGET_MS);
  });
});
