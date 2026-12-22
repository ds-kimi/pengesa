import { describe, expect, it } from 'vitest';
import {
  buildCandidates,
  detectSqlInjection,
  type SqlCheckOptions,
  type Token,
  tokenizeMysql,
  tokenizePostgres,
  tokenizeSqlite,
} from '../src/index.ts';

const kinds = (sql: string, tokens: Token[]) =>
  tokens.filter((t) => t.kind !== 'space').map((t) => `${t.kind}:${sql.slice(t.start, t.end)}`);

function check(sql: string, value: string, options: SqlCheckOptions) {
  return detectSqlInjection(sql, buildCandidates([{ source: 'query', key: 'q', value }]), options);
}

describe('MySQL tokenizer', () => {
  const read = (sql: string, options = {}) => kinds(sql, tokenizeMysql(sql, options));

  it('reads # and "-- " as comments, and --x as arithmetic', () => {
    expect(read('1 # x\n2')).toEqual(['number:1', 'comment:# x', 'number:2']);
    expect(read('1 -- x\n2')).toEqual(['number:1', 'comment:-- x', 'number:2']);
    expect(read('1 --x')).not.toContain('comment:--x');
    expect(read('1 --')).toEqual(['number:1', 'comment:--']);
  });

  it('reads the content of a conditional comment as code', () => {
    expect(read('1 /*!50000 OR 2*/')).toEqual([
      'number:1',
      'operator:/*!50000',
      'word:OR',
      'number:2',
      'operator:*/',
    ]);
    expect(read('/*M! x*/')[0]).toBe('operator:/*M!');
    expect(read('/* /* */ 1')).toEqual(['comment:/* /* */', 'number:1']);
  });

  it('lets a backslash escape in both kinds of string unless told otherwise', () => {
    expect(read('\'a\\\'b\' "c\\"d"')).toEqual(["string:'a\\'b'", 'string:"c\\"d"']);
    expect(read("'a\\' 1", { backslashEscapes: false })).toEqual(["string:'a\\'", 'number:1']);
    expect(read('"a" `b``c`', { ansiQuotes: true })).toEqual(['quoted:"a"', 'quoted:`b``c`']);
  });

  it('keeps a prefix or introducer with its string', () => {
    expect(read("N'a' x'41' _utf8mb4'b'")).toEqual([
      "string:N'a'",
      "string:x'41'",
      "string:_utf8mb4'b'",
    ]);
  });
});

describe('SQLite tokenizer', () => {
  const read = (sql: string) => kinds(sql, tokenizeSqlite(sql));

  it('reads the three ways to quote a name', () => {
    expect(read('"a""b" `c``d` [e f]')).toEqual(['quoted:"a""b"', 'quoted:`c``d`', 'quoted:[e f]']);
  });

  it('takes no backslash escape and does not nest comments', () => {
    expect(read("'a\\' 1")).toEqual(["string:'a\\'", 'number:1']);
    expect(read('/* /* */ 1 -- x')).toEqual(['comment:/* /* */', 'number:1', 'comment:-- x']);
  });
});

describe('SQL injection check per dialect', () => {
  const mysql = { dialect: 'mysql' } as const;
  const sqlite = { dialect: 'sqlite' } as const;

  it('finds a MySQL comment that cuts the query', () => {
    expect(
      check("SELECT 1 FROM t WHERE a = '' OR 1=1 #' AND b = 1", "' OR 1=1 #", mysql),
    ).toBeDefined();
    expect(check('SELECT 1 FROM t WHERE a = 1 OR 1=1 -- ', '1 OR 1=1 -- ', mysql)).toBeDefined();
  });

  it('finds a value that turns a comment into code', () => {
    const sql = 'SELECT 1 FROM t /*!50000 UNION SELECT 2*/';
    expect(check(sql, '!50000 UNION SELECT 2', mysql)).toBeDefined();
  });

  it('finds a backslash that swallows the closing quote in MySQL only', () => {
    const sql = "SELECT 1 FROM t WHERE a = 'x\\' AND b = ' OR 1=1 #'";
    expect(check(sql, 'x\\', mysql)).toBeDefined();
    expect(check(sql, 'x\\', { ...mysql, backslashEscapes: false })).toBeUndefined();
    expect(check("SELECT 1 FROM t WHERE a = 'x\\'", 'x\\', sqlite)).toBeUndefined();
  });

  it('leaves a backslash before a LIKE wildcard the developer wrote', () => {
    expect(check("SELECT 1 FROM t WHERE a LIKE '%x\\%'", 'x\\', mysql)).toBeUndefined();
  });

  it('leaves values that stay inside a string or a quoted name', () => {
    expect(check("SELECT 1 FROM t WHERE a = 'O\\'Brien'", "O'Brien", mysql)).toBeUndefined();
    expect(check("SELECT 1 FROM t WHERE a = 'O''Brien'", "O'Brien", sqlite)).toBeUndefined();
    expect(check('SELECT a AS `x``y` FROM t', 'x`y', mysql)).toBeUndefined();
    expect(check('SELECT a AS [x y] FROM t', 'x y', sqlite)).toBeUndefined();
    expect(check('SELECT 1 /* a /* b */', 'a /* b', sqlite)).toBeUndefined();
  });

  it('finds a value that closes a bracketed or backticked name', () => {
    expect(check('SELECT a AS [x] FROM u --] FROM t', 'x] FROM u --', sqlite)).toBeDefined();
    expect(check('SELECT a AS `x` FROM u #` FROM t', 'x` FROM u #', mysql)).toBeDefined();
  });
});

describe('a carriage return in a line comment', () => {
  it('ends it for Postgres only', () => {
    const sql = "SELECT 1 -- it's\r + 1\n";
    const last = (tokenize: (sql: string) => { kind: string }[]) => tokenize(sql).at(-2)?.kind;
    expect(last(tokenizePostgres)).toBe('number');
    expect(last(tokenizeMysql)).toBe('comment');
    expect(last(tokenizeSqlite)).toBe('comment');
  });
});

describe('a quoted name right after an operator', () => {
  const attack = "' OR 1=1 -- ";

  it.each(['mysql', 'sqlite'] as const)('%s: does not hide the string after it', (dialect) => {
    for (const before of ['a=`b`', 't.`a`=`t`.`b`', 'a>=`b`', '1+`b`']) {
      const sql = `SELECT 1 FROM t WHERE ${before} AND n = '${attack}'`;
      expect(check(sql, attack, { dialect }), before).toBeDefined();
      expect(check(sql.replace(attack, 'Anne Marie'), 'Anne Marie', { dialect })).toBeUndefined();
    }
  });

  it('nor does a conditional comment closed right before a star', () => {
    const sql = `SELECT /*!40001 SQL_NO_CACHE */* FROM t WHERE n = '${attack}'`;
    expect(check(sql, attack, { dialect: 'mysql' })).toBeDefined();
    expect(kinds('2*/* c */3', tokenizeMysql('2*/* c */3'))).toEqual([
      'number:2',
      'operator:*',
      'comment:/* c */',
      'number:3',
    ]);
  });
});
