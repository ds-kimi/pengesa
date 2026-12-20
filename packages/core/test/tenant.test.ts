import { describe, expect, it } from 'vitest';
import { checkTenantSql, resolveConfig, type TenantSqlCheck } from '../src/index.ts';

const base: TenantSqlCheck = { dialect: 'postgres', tenant: 't1', column: 'tenant_id' };
const check = (sql: string, extra: Partial<TenantSqlCheck> = {}) =>
  checkTenantSql(sql, { ...base, ...extra });
const sure = (sql: string, extra?: Partial<TenantSqlCheck>) => check(sql, extra)?.sure;

describe('tenant check: SELECT, UPDATE, DELETE', () => {
  it('reports a query with no tenant filter', () => {
    expect(check('SELECT * FROM invoices WHERE id = $1', { values: [5] })).toEqual({
      sure: true,
      reason: 'no filter on invoices.tenant_id',
    });
  });

  it('passes a filter bound to the tenant, and refuses one bound to another', () => {
    const sql = 'SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2';
    expect(check(sql, { values: [5, 't1'] })).toBeUndefined();
    expect(check(sql, { values: [5, 't2'] })?.reason).toContain('another tenant');
    expect(check(sql)).toBeUndefined();
  });

  it('reads literals, casts, groups, qualifiers and both sides of =', () => {
    expect(check("SELECT 1 FROM invoices WHERE 't1' = tenant_id")).toBeUndefined();
    expect(
      check("SELECT 1 FROM invoices i WHERE (i.tenant_id = 't1' AND i.id = 2)"),
    ).toBeUndefined();
    expect(
      check('SELECT 1 FROM invoices WHERE tenant_id = $1::uuid', { values: ['t1'] }),
    ).toBeUndefined();
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id = 't2'")).toBe(true);
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id > 't1'")).toBe(true);
    expect(
      check("SELECT 1 FROM invoices WHERE amount BETWEEN 1 AND 2 AND tenant_id = 't1'"),
    ).toBeUndefined();
  });

  it('checks UPDATE and DELETE', () => {
    expect(sure('UPDATE invoices SET paid = true WHERE id = 1')).toBe(true);
    expect(check("UPDATE invoices SET paid = true WHERE tenant_id = 't1'")).toBeUndefined();
    expect(sure('DELETE FROM invoices')).toBe(true);
    expect(check("DELETE FROM invoices WHERE tenant_id = 't1' RETURNING id")).toBeUndefined();
  });

  it('needs each joined table filtered by its own alias', () => {
    const join = 'SELECT * FROM invoices i JOIN lines l ON l.invoice_id = i.id';
    expect(sure(`${join} WHERE i.tenant_id = 't1'`)).toBe(true);
    expect(check(`${join} AND l.tenant_id = 't1' WHERE i.tenant_id = 't1'`)).toBeUndefined();
    expect(check(`${join} WHERE tenant_id = 't1'`)?.sure).toBe(false);
  });

  it('is unsure, never sure, about OR, subqueries, CTEs and unions', () => {
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id = 't1' OR id = 2")).toBe(false);
    expect(sure('SELECT 1 FROM invoices WHERE id IN (SELECT id FROM lines)')).toBe(false);
    expect(sure('WITH x AS (SELECT 1) SELECT * FROM invoices')).toBe(false);
    expect(sure('SELECT * FROM (SELECT * FROM invoices) s')).toBe(false);
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id = 't1' UNION SELECT 2 FROM x")).toBe(false);
  });

  it('skips tables not listed, ignored tables and non-table words', () => {
    const sql = 'SELECT * FROM invoices WHERE id = 1';
    expect(check(sql, { tables: ['users'] })).toBeUndefined();
    expect(check(sql, { ignore: ['invoices'] })).toBeUndefined();
    expect(check('SELECT EXTRACT(YEAR FROM now())', { tables: ['now'] })).toBeUndefined();
    expect(check('SELECT 1')).toBeUndefined();
    expect(check('BEGIN; SET search_path TO app')).toBeUndefined();
    expect(sure('SELECT 1; SELECT * FROM invoices')).toBe(true);
  });
});

describe('tenant check: INSERT', () => {
  it('needs the column set to the tenant in every row', () => {
    expect(
      check("INSERT INTO invoices (id, tenant_id) VALUES (1, 't1'), (2, 't1')"),
    ).toBeUndefined();
    expect(sure("INSERT INTO invoices (id, tenant_id) VALUES (1, 't1'), (2, 't2')")).toBe(true);
    expect(sure('INSERT INTO invoices (id) VALUES (1)')).toBe(true);
    const bound = 'INSERT INTO invoices (id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING';
    expect(check(bound, { values: [1, 't1'] })).toBeUndefined();
    expect(sure(bound, { values: [1, 't9'] })).toBe(true);
  });

  it('is unsure about shapes it does not read', () => {
    expect(sure('INSERT INTO invoices VALUES (1, 2)')).toBe(false);
    expect(sure('INSERT INTO invoices (id, tenant_id) SELECT id, tenant_id FROM x')).toBe(false);
    expect(sure("INSERT INTO invoices (id, tenant_id) VALUES (1, lower('T1'))")).toBe(false);
  });
});

describe('tenant check: dialects and generated SQL', () => {
  it('numbers ? placeholders in MySQL and SQLite, and reads names', () => {
    const sql = 'SELECT * FROM `invoices` WHERE id=? AND `tenant_id`=?';
    expect(check(sql, { dialect: 'mysql', values: [1, 't1'] })).toBeUndefined();
    expect(sure(sql, { dialect: 'mysql', values: [1, 't2'] })).toBe(true);
    expect(
      check('SELECT * FROM invoices WHERE tenant_id = ?2', {
        dialect: 'sqlite',
        values: [0, 't1'],
      }),
    ).toBeUndefined();
    const named = 'SELECT * FROM invoices WHERE tenant_id = :tenant';
    expect(check(named, { dialect: 'sqlite', values: { tenant: 't1' } })).toBeUndefined();
    expect(sure(named, { dialect: 'sqlite', values: { tenant: 'x' } })).toBe(true);
    expect(sure(named, { dialect: 'sqlite', values: {} })).toBe(false);
  });

  it('passes the queries Drizzle and Prisma write when they filter', () => {
    const drizzle =
      'select "id", "tenant_id" from "invoices" where ("invoices"."id" = $1 and "invoices"."tenant_id" = $2)';
    expect(check(drizzle, { values: [1, 't1'] })).toBeUndefined();
    const prisma =
      'SELECT "public"."Invoice"."id" FROM "public"."Invoice" WHERE ("public"."Invoice"."tenantId" = $1 AND 1=1) OFFSET $2';
    expect(
      checkTenantSql(prisma, { ...base, column: 'tenantid', values: ['t1', 0] }),
    ).toBeUndefined();
    const v3 = 'SELECT * FROM invoices WHERE id = $0 AND tenant_id = $0';
    expect(check(v3, { values: [1, 't1'] })).toBeUndefined();
    expect(sure(v3, { values: ['t1', 2] })).toBe(true);
  });
});

describe('tenant config', () => {
  it('keeps the column as written and lower-cases table names', () => {
    const { tenant } = resolveConfig({ tenant: { column: 'tenantId', tables: ['Invoices'] } });
    expect(tenant).toEqual({ column: 'tenantId', tables: ['invoices'], ignore: [] });
    expect(resolveConfig({}).tenant).toBeUndefined();
  });

  it('stops the app on a bad tenant option, naming the key', () => {
    const bad = (tenant: unknown) => () => resolveConfig({ tenant } as never);
    expect(bad('tenant_id')).toThrow(/tenant must be an object/);
    expect(bad({ column: 'a b' })).toThrow(/tenant.column must be a column name/);
    expect(bad({ column: 'tenant_id', tables: 'x' })).toThrow(/tenant.tables must be a list/);
    expect(bad({ column: 'tenant_id', other: 1 })).toThrow(/tenant: unknown option "other"/);
  });
});
