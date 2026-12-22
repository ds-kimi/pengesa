import { describe, expect, it } from 'vitest';
import { queryShape, type SqlDialect } from '../src/index.ts';

const DIALECTS: SqlDialect[] = ['postgres', 'mysql', 'sqlite'];

describe('queryShape, every dialect', () => {
  const same: Array<[string, string, string[]]> = [
    [
      'literals',
      'select id from users where name = ? and age > ? limit ?',
      [
        "SELECT id FROM users WHERE name = 'ada' AND age > 30 LIMIT 10",
        "SELECT id FROM users WHERE name = 'O''Brien' AND age > -1.5e3 LIMIT 0",
        "SELECT id FROM users WHERE name = '' AND age > 0x1F LIMIT 1",
      ],
    ],
    [
      'comments, case and spacing',
      'select id, name from users where id = ?',
      [
        'SELECT id,name FROM users WHERE id=1',
        '/* list */ select ID , Name\n\tfrom Users where id = 2 -- by id',
        'select id, name from users where id = 3 ;',
      ],
    ],
    [
      'a list of values',
      'select * from t where id in (?) and a = ?',
      [
        'SELECT * FROM t WHERE id IN (1) AND a = 1',
        "SELECT * FROM t WHERE id IN (1, -2,'3', NULL) AND a = 1",
      ],
    ],
    [
      'rows of an insert',
      'insert into t(a, b) values (?, ?)',
      [
        "INSERT INTO t (a, b) VALUES (1, 'x')",
        "INSERT INTO t (a, b) VALUES (1, 'x'), (2, NULL), (3, true)",
      ],
    ],
    [
      'rows that call a function',
      'insert into t values (now(), ?)',
      ['INSERT INTO t VALUES (NOW(), 1)', 'INSERT INTO t VALUES (NOW(), 1), (NOW(), 2)'],
    ],
    [
      'rows inside IN',
      'select ? from t where (a, b) in ((?, ?))',
      [
        'SELECT 1 FROM t WHERE (a, b) IN ((1, 2))',
        'SELECT 1 FROM t WHERE (a, b) IN ((1, 2), (3, 4), (5, 6))',
      ],
    ],
    [
      'signs',
      'select a - ? from t where b = ? limit ?',
      ['SELECT a - 1 FROM t WHERE b = -1 LIMIT -1', 'SELECT a -1 FROM t WHERE b=+2 LIMIT 5'],
    ],
  ];
  for (const dialect of DIALECTS) {
    for (const [name, shape, queries] of same) {
      it(`${dialect}: ${name}`, () => {
        for (const sql of queries) expect(queryShape(sql, dialect), sql).toBe(shape);
      });
    }
  }

  const different: Array<[string, string, string]> = [
    ['a column compared with itself', 'WHERE id = 5', 'WHERE id = id'],
    ['one more condition', 'WHERE id = 5', 'WHERE id = 5 OR 1=1'],
    ['another column', 'ORDER BY name', 'ORDER BY password'],
    ['a direction', 'ORDER BY name', 'ORDER BY name DESC'],
    ['a subquery in a list', 'WHERE id IN (1, 2)', 'WHERE id IN (1, (SELECT 2))'],
    ['a function in a list', 'WHERE id IN (1, 2)', 'WHERE id IN (1, sleep(2))'],
    ['the arguments of a call', 'WHERE f(1)', 'WHERE f(1, 2)'],
    ['a second statement', 'WHERE id = 5', 'WHERE id = 5; DROP TABLE t'],
    ['a row with more columns', 'VALUES (1, 2)', 'VALUES (1, 2, 3)'],
    ['a row that reads a table', 'VALUES (1, 2)', 'VALUES (1, 2), (1, (SELECT 2))'],
    ['NULL as syntax', 'WHERE a IS NULL', 'WHERE a IS NOT NULL'],
    ['a true condition', 'WHERE a = 1', 'WHERE a = 1 OR TRUE'],
  ];
  for (const dialect of DIALECTS) {
    it(`${dialect}: tells queries apart`, () => {
      for (const [name, a, b] of different) {
        const [one, two] = [a, b].map((tail) => queryShape(`SELECT * FROM t ${tail}`, dialect));
        expect(one, name).toBeDefined();
        expect(two, name).toBeDefined();
        expect(one, name).not.toBe(two);
      }
    });
  }
});

describe('queryShape, placeholders', () => {
  const placeholders: Array<[SqlDialect, string]> = [
    ['postgres', 'SELECT * FROM t WHERE a=$1 AND b IN ($2,$3)'],
    ['mysql', 'SELECT * FROM t WHERE a=? AND b IN (?,?)'],
    ['mysql', 'SELECT * FROM t WHERE a=:a AND b IN (:b,:c)'],
    ['sqlite', 'SELECT * FROM t WHERE a=? AND b IN (?,?)'],
    ['sqlite', 'SELECT * FROM t WHERE a=?1 AND b IN (?2,?3)'],
    ['sqlite', 'SELECT * FROM t WHERE a=@a AND b IN (@b, @c)'],
    ['sqlite', 'SELECT * FROM t WHERE a=$a AND b IN ($b, $c)'],
  ];
  it('read like the values they stand for', () => {
    for (const [dialect, sql] of placeholders) {
      expect(queryShape(sql, dialect), sql).toBe('select * from t where a = ? and b in (?)');
    }
  });

  it('keep the jsonb operators and casts of Postgres', () => {
    expect(queryShape("SELECT a::text FROM t WHERE doc ? 'k'")).toBe(
      'select a::text from t where doc ? ?',
    );
    expect(queryShape("SELECT 1 FROM t WHERE doc ?| ARRAY['a', 'b']")).toBe(
      'select ? from t where doc ?| array[?]',
    );
  });

  it('keep the variables of a MySQL server', () => {
    expect(queryShape('SELECT @@version', 'mysql')).toBe('select @@ version');
    expect(queryShape('SELECT a FROM t WHERE b = @c', 'mysql')).toBe(
      'select a from t where b = @ c',
    );
  });
});

describe('queryShape, queries it cannot read', () => {
  it('have no shape', () => {
    for (const dialect of DIALECTS) {
      expect(queryShape("SELECT 'a", dialect)).toBeUndefined();
      expect(queryShape('SELECT 1 /* a', dialect)).toBeUndefined();
      expect(queryShape('SELECT 1 \\ 2', dialect)).toBeUndefined();
      expect(queryShape('SELECT 1 \u0000', dialect)).toBeUndefined();
    }
  });

  it('is asked how the server reads a backslash when it matters', () => {
    const split = "SELECT * FROM u WHERE a = '\\' AND b = ' OR 1=1 --'";
    expect(queryShape(split)).toBeUndefined();
    expect(queryShape(split, 'postgres', { backslashEscapes: false })).toBe(
      'select * from u where a = ? and b = ?',
    );
    expect(queryShape(split, 'postgres', { backslashEscapes: true })).toBe(
      'select * from u where a = ? or ? = ?',
    );
    expect(queryShape("SELECT 'C:\\temp'")).toBe('select ?');
  });

  it('reads quotes the way the server is set', () => {
    const sql = 'SELECT "a" FROM t';
    expect(queryShape(sql, 'mysql')).toBe('select ? from t');
    expect(queryShape(sql, 'mysql', { ansiQuotes: true })).toBe('select "a" from t');
  });
});

describe('queryShape, long input', () => {
  const units = [
    '(',
    ')',
    '1,',
    '(1),',
    "('a',",
    '?',
    '-',
    '-1',
    '$a$',
    ':a',
    '@a',
    'in (1) ',
    '[1]',
  ];
  // Another program can hold the processor during one run, hardly during three.
  const fastest = (run: () => void): number => {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 3 && best >= 250; i++) {
      const started = performance.now();
      run();
      best = Math.min(best, performance.now() - started);
    }
    return best;
  };
  it('takes time in step with the length', () => {
    for (const dialect of DIALECTS) {
      for (const unit of units) {
        for (const lead of ['', 'insert into t values ', 'select 1 in (']) {
          const sql = lead + unit.repeat(20_000 / unit.length);
          expect(
            fastest(() => queryShape(sql, dialect)),
            `${dialect} ${lead}${unit}`,
          ).toBeLessThan(250);
        }
      }
    }
  });

  it('gives a long insert the shape of a short one', () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => `(${i}, 'n${i}')`).join(',');
    expect(queryShape(`INSERT INTO t VALUES ${rows}`)).toBe('insert into t values (?, ?)');
  });
});
