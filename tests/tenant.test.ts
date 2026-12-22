import Database from 'better-sqlite3';
import { afterAll, describe, expect, it } from 'vitest';
import { checkTenantSql } from '../packages/core/src/index.ts';

// The promise of the tenant check, asked of a real engine: a query it lets
// pass gives back no row of another tenant. The queries are random but the
// same on every run.

let state = 20_261_222;
function below(limit: number): number {
  state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
  return (state >> 8) % limit;
}
const pick = <T>(list: readonly T[]): T => list[below(list.length)] as T;

interface Table {
  name: string;
  alias: string;
}

const JOINS = ['join', 'left join', 'right outer join', 'full join', 'cross join', ','];
const AFTER = ['= 0', 'is null', "<> 'a'", "|| 'x'", 'collate nocase'];

function test(tables: readonly Table[]): string {
  const { alias } = pick(tables);
  const own = tables.length === 1 && below(2) ? '' : `${alias}.`;
  return pick([
    `${own}tenant_id = 't1'`,
    `'t1' == ${own}tenant_id`,
    `${own}tenant_id = 't1' ${pick(AFTER)}`,
    `${own}x between 0 and 1`,
    `${own}x is distinct from 1`,
    `${alias}.id = ${pick(tables).alias}.id`,
  ]);
}

function condition(depth: number, tables: readonly Table[]): string {
  const inner = () => condition(depth - 1, tables);
  const kind = depth > 0 ? below(12) : 11;
  if (kind < 2) return `(${inner()})`;
  if (kind < 7) return `${inner()} ${pick(['and', 'and', 'and', 'or'])} ${inner()}`;
  if (kind === 7) return `not ${inner()}`;
  if (kind === 8) return `case when ${inner()} then ${test(tables)} else 1 end`;
  return test(tables);
}

/** A query on one to three tables that returns the tenant of every invoice row. */
function query(): string {
  const tables: Table[] = [{ name: 'invoices', alias: pick(['invoices', 'i']) }];
  let from = `invoices ${tables[0]?.alias}`;
  for (let n = below(3); n > 0; n--) {
    const table = { name: pick(['invoices', 'lines']), alias: `t${n}` };
    const join = pick(JOINS);
    tables.push(table);
    from += ` ${join} ${table.name} ${table.alias}`;
    if (join !== ',') from += ` on ${condition(below(3), tables)}`;
  }
  const shown = tables.filter((t) => t.name === 'invoices').map((t) => `${t.alias}.tenant_id`);
  return `select ${shown.join(', ')} from ${from} where ${condition(below(4), tables)}`;
}

describe('the tenant check against SQLite', () => {
  const db = new Database(':memory:');
  for (const name of ['invoices', 'lines']) {
    db.exec(`CREATE TABLE ${name} (id INT, tenant_id TEXT, x INT)`);
    for (let i = 0; i < 6; i++)
      db.exec(`INSERT INTO ${name} VALUES (${i % 4}, 't${1 + (i % 2)}', ${i % 3})`);
  }
  afterAll(() => void db.close());

  it('passes no query that returns a row of another tenant', () => {
    const limits = { dialect: 'sqlite', tenant: 't1', column: 'tenant_id' } as const;
    const leaks: string[] = [];
    let passed = 0;
    for (let n = 0; n < 8_000; n++) {
      const sql = query();
      if (checkTenantSql(sql, { ...limits, tables: ['invoices'] })) continue;
      passed++;
      const rows = db.prepare(sql).raw().all() as (string | null)[][];
      if (rows.some((row) => row.some((id) => id !== null && id !== 't1'))) leaks.push(sql);
    }
    expect(passed).toBeGreaterThan(500);
    expect(leaks).toEqual([]);
  });
});
