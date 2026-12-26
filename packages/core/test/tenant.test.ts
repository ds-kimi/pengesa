import { describe, expect, it } from 'vitest';
import { tablesIn } from '../src/detect/tenant/tables/refs.ts';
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

  it('finds the value of `$2` in an object, as Sequelize binds it to SQLite', () => {
    const sql = 'SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2';
    expect(check(sql, { dialect: 'sqlite', values: { $1: 5, $2: 't1' } })).toBeUndefined();
    expect(sure(sql, { dialect: 'sqlite', values: { $1: 5, $2: 't2' } })).toBe(true);
    expect(sure(sql, { dialect: 'sqlite', values: { $1: 5 } })).toBe(false);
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

  it('ends the WHERE where MySQL locks the rows or keeps them', () => {
    const mysql = (sql: string) => check(sql, { dialect: 'mysql' });
    const own = "SELECT * FROM invoices WHERE tenant_id = 't1'";
    for (const end of ['LOCK IN SHARE MODE', 'FOR SHARE', 'INTO @a'])
      expect(mysql(`${own} ${end}`), end).toBeUndefined();
    expect(mysql(`${own} OR lock IN (1) LOCK IN SHARE MODE`)?.reason).toMatch(/no filter/);
    expect(mysql('SELECT * FROM invoices LOCK IN SHARE MODE')?.sure).toBe(true);
    expect(mysql(`${own} AND lock IN (1)`)).toBeUndefined();
  });

  it('counts the ON of an outer join for the side it filters only', () => {
    const query = (join: string, on: string) =>
      `SELECT * FROM invoices i ${join} JOIN lines l ON l.invoice_id = i.id AND ${on}`;
    const only = { tables: ['invoices'] };
    expect(sure(query('LEFT', "i.tenant_id = 't1'"), only)).toBe(true);
    expect(sure(query('FULL OUTER', "i.tenant_id = 't1'"), only)).toBe(true);
    expect(check(query('RIGHT', "i.tenant_id = 't1'"), only)).toBeUndefined();
    expect(check(query('INNER', "i.tenant_id = 't1'"), only)).toBeUndefined();
    const lines = { tables: ['lines'] };
    expect(check(query('LEFT OUTER', "l.tenant_id = 't1'"), lines)).toBeUndefined();
    expect(sure(query('RIGHT', "l.tenant_id = 't1'"), lines)).toBe(true);
  });

  it('finds every table of a list, a self join and a DELETE ... USING', () => {
    const only = { tables: ['invoices'] };
    expect(
      sure("SELECT 1 FROM a JOIN b ON b.id = a.id, invoices WHERE a.tenant_id = 't1'", only),
    ).toBe(true);
    expect(sure("UPDATE a, invoices i SET i.x = 1 WHERE a.tenant_id = 't1'", only)).toBe(true);
    expect(sure("DELETE FROM a USING invoices i WHERE a.tenant_id = 't1'", only)).toBe(true);
    expect(
      sure(
        "SELECT 1 FROM invoices JOIN invoices p ON p.id = invoices.up WHERE invoices.tenant_id = 't1'",
      ),
    ).toBe(true);
    expect(sure('MERGE INTO invoices i USING x ON x.id = i.id WHEN MATCHED THEN DELETE')).toBe(
      false,
    );
  });

  it('passes a filter written the way each engine allows', () => {
    const where = 'SELECT 1 FROM invoices WHERE';
    const mysql = { dialect: 'mysql', values: ['t1'] } as const;
    const sqlite = { dialect: 'sqlite' } as const;
    expect(check(`${where} paid = 1 && tenant_id = ?`, mysql)).toBeUndefined();
    expect(check(`${where} LEFT(name, 1) = 'a' AND tenant_id <=> ?`, mysql)).toBeUndefined();
    expect(sure(`${where} tenant_id = ? || paid = 1`, mysql)).toBe(false);
    expect(check(`${where} tenant_id == ?`, sqlite)).toBeUndefined();
    expect(check(`${where} tenant_id=@t`, { ...sqlite, values: { t: 't1' } })).toBeUndefined();
    expect(sure(`${where} tenant_id=@t`, { ...sqlite, values: { t: 't2' } })).toBe(true);
    expect(check(`${where} a IS DISTINCT FROM b AND tenant_id = 't1'::varchar(9)`)).toBeUndefined();
  });

  it('reads the clauses and hints of MySQL, and OR IGNORE of SQLite', () => {
    const mysql = (sql: string, ...values: unknown[]) => check(sql, { dialect: 'mysql', values });
    const where = 'SELECT ?? FROM invoices FORCE INDEX (i) WHERE invoices.tenant_id = ?';
    expect(mysql(`${where} AND x = ?`, ['id'], 't1', 5)).toBeUndefined();
    expect(mysql(`${where} AND x = ?`, ['id'], 't2', 't1')?.sure).toBe(true);
    expect(mysql('SELECT 1 FROM invoices WHERE tenant_id = ? AND a XOR b', 't1')?.sure).toBe(false);
    const update = 'UPDATE OR IGNORE invoices SET x = 1 WHERE';
    const sqlite = { dialect: 'sqlite', tables: ['invoices'] } as const;
    expect(sure(`${update} id = 1`, sqlite)).toBe(true);
    expect(check(`${update} invoices.tenant_id = 't1'`, sqlite)).toBeUndefined();
  });

  it('reads a value in brackets of its own', () => {
    const where = 'SELECT 1 FROM invoices WHERE tenant_id =';
    for (const value of ['($1)', '($1)::uuid', '(($1::text))::uuid'])
      expect([value, check(`${where} ${value}`, { values: ['t1'] })]).toEqual([value, undefined]);
    expect(check(`${where} ($1)::uuid`, { values: ['t2'] })?.sure).toBe(true);
    expect(check(`${where} ($1 || 'x')`, { values: ['t1'] })?.sure).toBe(true);
  });

  it('is unsure about a column compared with a call, for that table only', () => {
    const where = 'SELECT 1 FROM invoices i WHERE i.tenant_id =';
    for (const call of ['CAST($1 AS uuid)', "current_setting('app.tenant')::uuid"])
      expect(check(`${where} ${call}`)).toEqual({
        sure: false,
        reason: 'invoices.tenant_id is compared with an expression',
      });
    expect(check('SELECT 1 FROM invoices WHERE ?? = ?', { dialect: 'mysql' })?.sure).toBe(false);
    expect(sure(`${where} ANY($1)`)).toBe(true);
    expect(sure(`${where} lower('t1') <> 'x'`)).toBe(true);
    const join = 'SELECT 1 FROM invoices i JOIN lines l ON l.id = i.id WHERE l.tenant_id = f(1)';
    expect(sure(join)).toBe(true);
  });

  it('reads || and && of MySQL before another operator', () => {
    const mysql = { dialect: 'mysql', values: ['t1'] } as const;
    expect(sure('SELECT * FROM invoices WHERE tenant_id = ? AND a ||!b', mysql)).toBe(false);
    expect(sure('SELECT * FROM invoices WHERE a &&!b && tenant_id = ?', mysql)).toBeUndefined();
  });

  it('is sure when any table or statement is, whatever comes before it', () => {
    const joined =
      'SELECT * FROM a JOIN b ON a.id = b.id WHERE a.tenant_id = own() AND b.tenant_id';
    expect(sure(`${joined} = 't2'`)).toBe(true);
    expect(sure(`${joined} = 't1'`)).toBe(false);
    expect(sure('SELECT 1 FROM a WHERE id IN (SELECT 1); DELETE FROM invoices')).toBe(true);
  });

  it('knows a table by its schema too', () => {
    const tables = ['sales.invoices'];
    for (const name of ['sales.invoices', 'shop.sales.invoices', 'invoices', '"sales"."Invoices"'])
      expect(sure(`SELECT * FROM ${name}`, { tables })).toBe(true);
    expect(check('SELECT * FROM audit.invoices', { tables })).toBeUndefined();
    expect(check('SELECT * FROM audit.invoices', { ignore: ['audit.invoices'] })).toBeUndefined();
    expect(sure('SELECT * FROM invoices', { ignore: ['audit.invoices'] })).toBe(true);
  });

  it('sees tables in brackets', () => {
    expect(sure('SELECT * FROM (invoices)')).toBe(false);
    expect(
      sure('SELECT * FROM (a JOIN invoices ON a.id = invoices.id)', { tables: ['invoices'] }),
    ).toBe(false);
    expect(
      check('SELECT EXTRACT(YEAR FROM (day)) FROM plans', { ignore: ['plans'] }),
    ).toBeUndefined();
  });

  it('is unsure, never sure, about OR, subqueries, CTEs and unions', () => {
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id = 't1' OR id = 2")).toBe(false);
    expect(sure("SELECT 1 FROM invoices WHERE tenant_id = 't1' AND a = 1 OR id = 2")).toBe(false);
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
  it('is not confused by the commas of an array', () => {
    const sql = 'INSERT INTO invoices (tags, tenant_id) VALUES (ARRAY[1, 2, 3], $1)';
    expect(check(sql, { values: ['t1'] })).toBeUndefined();
    expect(sure(sql, { values: ['t2'] })).toBe(true);
  });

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

  it('reads the rows of a bulk insert, and an INSERT without INTO', () => {
    const bulk = (...rows: unknown[]) =>
      sure('INSERT INTO invoices (tenant_id, x) VALUES ?', { dialect: 'mysql', values: [rows] });
    expect(bulk(['t1', 1], ['t1', 2])).toBeUndefined();
    expect(bulk(['t1', 1], ['t2', 2])).toBe(true);
    const short = 'INSERT IGNORE invoices (tenant_id) VALUES (?)';
    expect(sure(short, { dialect: 'mysql', values: ['t2'] })).toBe(true);
    expect(check(short, { dialect: 'mysql', values: ['t1'] })).toBeUndefined();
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

describe('a write inside a query', () => {
  it.each([
    'WITH gone AS (DELETE FROM invoices RETURNING *) SELECT * FROM gone',
    'WITH a AS (UPDATE invoices SET paid = true RETURNING id) SELECT id FROM a',
    "WITH a AS (INSERT INTO invoices (tenant_id) VALUES ('t2') RETURNING id) SELECT id FROM a",
    'WITH a AS (SELECT 1), b AS (DELETE FROM x USING invoices WHERE true) SELECT 1',
  ])('is reported: %s', (sql) => {
    expect(sure(sql)).toBe(false);
  });

  it('names the tables it reads in brackets, as a query does', () => {
    const write = 'UPDATE x SET n = 1 FROM (b JOIN invoices ON true)';
    const inside = `WITH a AS (${write} RETURNING 1) SELECT extract(year from day) FROM a`;
    expect(tablesIn(write, 'postgres')).toEqual(['x', 'b', 'invoices']);
    expect(tablesIn(inside, 'postgres')).toEqual(['x', 'b', 'invoices', 'a']);
  });

  it('is no name in the arguments of a function', () => {
    expect(check("SELECT f(insert('a', 1, 1, 'b')), extract(year from invoices)")).toBeUndefined();
  });
});

describe('tenant config', () => {
  it('keeps the column as written and lower-cases table names', () => {
    const { tenant } = resolveConfig({ tenant: { column: 'tenantId', tables: ['Invoices'] } });
    expect(tenant).toEqual({ column: 'tenantId', tables: ['invoices'], ignore: [] });
    expect(resolveConfig({}).tenant).toBeUndefined();
  });

  it('takes the setting of row-level security, whose case Postgres ignores', () => {
    const { tenant } = resolveConfig({ tenant: { setting: 'App.tenant_id', ignore: ['Plans'] } });
    expect(tenant).toEqual({ setting: 'app.tenant_id', tables: undefined, ignore: ['plans'] });
    const three = resolveConfig({ tenant: { setting: 'request.jwt.claims' } });
    expect(three.tenant?.setting).toBe('request.jwt.claims');
  });

  it('stops the app on a bad setting, or on both ways at once', () => {
    const bad = (tenant: unknown) => () => resolveConfig({ tenant } as never);
    for (const setting of ['tenant_id', 'app.', 'app.tenant id', '', 1, null])
      expect(bad({ setting })).toThrow(/tenant.setting must be the name of a Postgres setting/);
    expect(bad({ column: 'org', setting: 'app.org' })).toThrow(/column or setting, not both/);
    expect(bad({})).toThrow(/tenant.column must be a column name/);
  });

  it('stops the app on a bad tenant option, naming the key', () => {
    const bad = (tenant: unknown) => () => resolveConfig({ tenant } as never);
    expect(bad('tenant_id')).toThrow(/tenant must be an object/);
    expect(bad({ column: 'a b' })).toThrow(/tenant.column must be a column name/);
    expect(bad({ column: 'tenant_id', tables: 'x' })).toThrow(/tenant.tables must be a list/);
    expect(bad({ column: 'tenant_id', other: 1 })).toThrow(/tenant: unknown option "other"/);
  });
});
