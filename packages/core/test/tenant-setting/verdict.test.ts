import { describe, expect, it } from 'vitest';
import { checkSetting, newState, readSetting, run } from '../../src/index.ts';

const setting = 'app.tenant_id';

function verdict(sql: string, held: string | null | undefined, more = {}) {
  const statements = readSetting({ sql, values: ['t1'], setting });
  const { during } = run(newState(held), statements);
  return checkSetting(statements, during, { setting, tenant: 't1', ...more });
}

describe('checkSetting', () => {
  it.each([
    'SELECT * FROM invoices',
    '(SELECT * FROM invoices) UNION (SELECT * FROM old_invoices)',
    'WITH a AS (SELECT * FROM invoices) SELECT * FROM a',
    'SELECT 1 WHERE EXISTS (SELECT 1 FROM invoices)',
    'INSERT INTO invoices (id) VALUES (1)',
    'UPDATE invoices SET id = 2',
    'DELETE FROM invoices',
    'COPY (SELECT * FROM invoices) TO STDOUT',
  ])('needs the tenant for %s', (sql) => {
    expect(verdict(sql, 't1')).toBeUndefined();
    expect(verdict(sql, 't2')).toMatchObject({ sure: true });
    expect(verdict(sql, null)).toMatchObject({ sure: true });
    expect(verdict(sql, undefined)).toMatchObject({ sure: false });
  });

  it.each([
    'SELECT 1',
    'SELECT * FROM access_of_person($1)',
    'SELECT * FROM pg_class',
    'BEGIN',
    'TRUNCATE invoices',
    'CREATE TABLE invoices (id int)',
  ])('has nothing to say of %s', (sql) => {
    expect(verdict(sql, null)).toBeUndefined();
  });

  it('says nothing of a likely value that is the tenant, and is unsure of another', () => {
    const sql = 'SELECT take_ticket(); SELECT * FROM invoices';
    expect(verdict(sql, 't1')).toBeUndefined();
    expect(verdict(sql, 't2')).toMatchObject({ sure: false });
    expect(verdict(sql, null)).toMatchObject({ sure: false });
  });

  it('keeps to the tables of the configuration', () => {
    const sql = 'SELECT * FROM plans';
    expect(verdict(sql, null, { tables: ['invoices'] })).toBeUndefined();
    expect(verdict(sql, null, { ignore: ['plans'] })).toBeUndefined();
    expect(verdict(sql, null, { tables: ['plans'] })?.sure).toBe(true);
  });

  it('reads one id in both cases of a uuid', () => {
    const id = '64B5F0F0-0000-4000-8000-00000000000A';
    const sql = 'SELECT * FROM invoices';
    expect(verdict(sql, id.toLowerCase(), { tenant: id })).toBeUndefined();
    expect(verdict(sql, 'T1')).toMatchObject({ sure: true });
  });

  it('checks each statement of a text with the value it runs with', () => {
    const text = "SET LOCAL app.tenant_id = 't1'; SELECT * FROM invoices";
    expect(verdict(`BEGIN; ${text}`, null)).toBeUndefined();
    expect(verdict(`BEGIN; ${text}; COMMIT; SELECT * FROM invoices`, null)?.sure).toBe(true);
  });
});
