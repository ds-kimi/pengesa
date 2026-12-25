import { describe, expect, it } from 'vitest';
import { lexemesOf } from '../../src/detect/tenant/lex/lexemes.ts';
import {
  fail,
  newState,
  type QueryValues,
  readSetting,
  run,
  type SettingState,
  storedRefs,
} from '../../src/index.ts';

const read = (sql: string, values?: QueryValues) =>
  readSetting({ sql, values, setting: 'app.org' });
const after = (state: SettingState, ...texts: string[]) =>
  texts.reduce((now, sql) => run(now, read(sql)).after, state);
const held = (...texts: string[]) => after(newState(null), ...texts).now;
const SET = "SELECT set_config('app.org', 't1', true)";

describe('the setting a connection holds', () => {
  it('ends a local value with its transaction, and takes none outside one', () => {
    expect(held('BEGIN', SET)).toBe('t1');
    expect(held('BEGIN', SET, 'COMMIT')).toBeNull();
    expect(held(SET)).toBeNull();
    expect(held("SET app.org = 't1'", 'BEGIN', SET, 'COMMIT')).toBe('t1');
  });

  it('undoes a session value with a ROLLBACK', () => {
    expect(held("SET app.org = 't1'", 'BEGIN', "SET app.org = 't2'", 'ROLLBACK')).toBe('t1');
  });

  it('reads the name and the value from parameters', () => {
    const sql = 'select set_config($1, $2, true)';
    const inside = after(newState(null), 'BEGIN');
    expect(run(inside, read(sql, ['app.org', 't1'])).after.now).toBe('t1');
    expect(run(inside, read(sql, ['app.person', 't1'])).after.now).toBeNull();
    expect(run(inside, read(sql)).after.now).toBeUndefined();
    expect(run(inside, read(sql, ['app.org', new Date()])).after.now).toBeUndefined();
  });

  it('does not know a value that is computed, or set by code of the app', () => {
    const uuid = "SELECT set_config('app.org', $1::uuid::text, false)";
    const id = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    expect(run(newState(null), read(uuid, [id])).after.now).toBe(id);
    expect(run(newState(null), read(uuid, [id.toUpperCase()])).after.now).toBeUndefined();
    for (const sql of ['SELECT app.login($1)', 'SELECT * FROM login()', 'DO $$ x $$', 'CALL f()'])
      expect([sql, held(sql)]).toEqual([sql, undefined]);
    for (const sql of ['SELECT now()', 'SELECT nextval($1)', 'SELECT slug(name) FROM invoices'])
      expect([sql, held(sql)]).toEqual([sql, null]);
  });

  it('keeps a value as a likely one once a function of the app ran', () => {
    const likely = { likely: 't1' };
    expect(held('BEGIN', SET, 'SELECT first_time($1)')).toEqual(likely);
    expect(held("SET app.org = 't1'", 'CALL f()', 'SELECT * FROM login()')).toEqual(likely);
    expect(held("SET app.org = 't1'", 'BEGIN', 'SELECT f()', 'ROLLBACK')).toBe('t1');
    expect(held("SET app.org = 't1'", 'SELECT f()', 'BEGIN', SET)).toBe('t1');
    expect(held("SET app.org = 't1'", 'SELECT f()', "SET app.org = 't2'")).toBe('t2');
    const lock = 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))';
    expect(held('BEGIN', SET, lock)).toBe('t1');
  });

  it('does not say what a query sees that sets the value itself', () => {
    const [state, both] = [after(newState(null), 'BEGIN'), `${SET}, id FROM invoices`];
    expect(run(state, read(both)).during).toEqual([undefined]);
    expect(run(after(state, SET), read(both)).during).toEqual(['t1']);
  });

  it('goes back after a failure', () => {
    const open = after(newState(null), 'BEGIN', 'SAVEPOINT a', SET);
    const failed = fail(open, read('SELECT 1/0'));
    expect(failed.tx?.failed).toBe(true);
    expect(after(failed, 'ROLLBACK TO a').now).toBeNull();
    expect(after(failed, 'COMMIT').tx).toBeUndefined();
    expect(fail(newState('t1'), read("SET app.org = 'x'; SELECT 1/0")).now).toBe('t1');
    expect(fail(newState('t1'), read('BEGIN; SELECT 1/0')).now).toBeUndefined();
  });

  it('is found again after it was lost', () => {
    const lost = fail(newState('t1'), read('BEGIN; SELECT 1/0'));
    expect(after(lost, SET).now).toBeUndefined();
    expect(after(lost, 'ROLLBACK', 'BEGIN', SET).now).toBe('t1');
    expect(after(lost, "SET app.org = 't1'").now).toBe('t1');
  });

  it('gives up on a quote after a backslash when the server may read it either way', () => {
    const sql = "SELECT '\\'; SET app.org = 't1'; --'";
    expect(held(sql)).toBeUndefined();
    const known = readSetting({ sql, values: [], setting: 'app.org', backslashEscapes: false });
    expect(run(newState(null), known).after.now).toBe('t1');
  });
});

describe('the stored tables of a statement', () => {
  const tables = (sql: string) => storedRefs(lexemesOf(sql, 'postgres')).map(({ path }) => path);

  it('leaves out functions, names of WITH and the catalog', () => {
    expect(tables('SELECT * FROM access_of_person($1) a')).toEqual([]);
    expect(tables('SELECT * FROM app.access($1), invoices')).toEqual(['invoices']);
    expect(
      tables('SELECT 1 FROM pg_catalog.pg_class, pg_roles, information_schema.tables'),
    ).toEqual([]);
    expect(tables('INSERT INTO invoices (id) VALUES (1)')).toEqual(['invoices']);
    expect(tables('WITH x (a) AS (SELECT 1) SELECT * FROM x')).toEqual([]);
  });

  it('keeps the table a name of WITH is made from', () => {
    const own = 'WITH invoices AS MATERIALIZED (SELECT * FROM invoices) SELECT * FROM invoices';
    expect(tables(own)).toEqual(['invoices']);
    const inner = 'SELECT * FROM (WITH x AS (SELECT 1) SELECT * FROM x) a JOIN x ON true';
    expect(tables(inner)).toEqual(['x']);
    expect(tables('WITH a AS (SELECT 1), b AS (SELECT * FROM a, c) SELECT * FROM b')).toEqual([
      'c',
    ]);
  });
});
