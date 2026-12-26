import { describe, expect, it } from 'vitest';
import { buildCandidates, detectSqlInjection, type UserValue } from '../src/index.ts';

function values(...list: string[]): UserValue[] {
  return list.map((value) => ({ source: 'query', key: 'q', value }));
}

/** Builds the query the way vulnerable code does and runs the check. */
function check(template: (v: string) => string, input: string, sent: string = input) {
  return detectSqlInjection(template(input), buildCandidates(values(sent)));
}

const quoted = (v: string) => `SELECT * FROM users WHERE name = '${v}'`;
const bare = (v: string) => `SELECT * FROM users WHERE id = ${v}`;
const ordered = (v: string) => `SELECT * FROM users ORDER BY ${v}`;

describe('detectSqlInjection: attacks', () => {
  const attacks: Array<[string, (v: string) => string, string]> = [
    ['quote break with OR', quoted, "x' OR '1'='1"],
    ['quote break with comment', quoted, "admin'--"],
    ['stacked query', quoted, "x'; DROP TABLE users; --"],
    ['union select', quoted, "x' UNION SELECT usename, passwd FROM pg_shadow --"],
    ['bare numeric tautology', bare, '1 OR 1=1'],
    ['bare union', bare, '0 UNION SELECT 1,2,3'],
    ['bare with block comment', bare, '1/**/OR/**/1=1'],
    ['bare subquery', bare, '(SELECT 1)'],
    ['bare stacked sleep', bare, '1; SELECT pg_sleep(5)'],
    ['comment opener only', bare, '1 --'],
    ['block comment opener', bare, '1 /*'],
    ['order by expression', ordered, '(CASE WHEN (1=1) THEN name ELSE id END)'],
    ['order by two terms', ordered, 'name desc'],
    ['dollar quote break', (v) => `SELECT $$${v}$$`, 'a$$ || version() || $$b'],
    ['quoted name break', (v) => `SELECT "${v}" FROM t`, 'x" FROM pg_shadow --'],
    ['backslash eats the closing quote of an E string', (v) => `SELECT E'${v}', 'x'`, 'abc\\'],
    ['quote pairs with the closing quote', (v) => `SELECT '${v}', 'x'`, "abc'"],
    ['nested comment opener', (v) => `SELECT 1 /* ${v} */ + 1`, 'a /* b'],
    ['nested comment opener split with the closer', (v) => `SELECT 1 /*${v}*/ + 1`, 'ab/'],
    ['quoted name pairs with the closer', (v) => `SELECT "${v}", "x" FROM t`, 'ab"'],
    ['cast and concat', bare, "1::text||'a'"],
  ];
  for (const [name, template, input] of attacks) {
    it(name, () => {
      expect(check(template, input)).toBeDefined();
    });
  }

  it('finds the one harmful place of a value sent many times', () => {
    const v = '(select 1)';
    const list = Array.from({ length: 2_000 }, () => `'${v}'`).join(', ');
    const query = (sort: string) => `SELECT * FROM t WHERE n IN (${list}) ORDER BY ${sort}`;
    expect(check(query, v)).toBeDefined();
    expect(check(query, 'name', v)).toBeUndefined();
  });

  it('reads a backslash in a national string the way the server does', () => {
    const sql = "SELECT N'\\', ' OR 1=1 --'";
    const find = (backslashEscapes: boolean) =>
      detectSqlInjection(sql, buildCandidates(values('\\', ' OR 1=1 --')), { backslashEscapes });
    expect(find(true)).toBeDefined();
    expect(find(false)).toBeUndefined();
  });

  it('reports the reason and the value as the client sent it', () => {
    const found = check(quoted, "x' OR '1'='1", 'x%27%20OR%20%271%27%3D%271');
    expect(found?.reason).toMatch(/quoted SQL string/);
    expect(found?.candidate.original).toBe('x%27%20OR%20%271%27%3D%271');
  });

  it('sees the backslash trick of standard_conforming_strings = off', () => {
    const sql = "SELECT * FROM u WHERE a = '\\' AND b = ' OR 1=1 --'";
    expect(detectSqlInjection(sql, buildCandidates(values('\\', ' OR 1=1 --')))).toBeDefined();
  });

  it('sees input the application transformed on the way', () => {
    const attack = "x' OR '1'='1";
    expect(check(quoted, attack.toLowerCase(), attack)).toBeDefined();
    expect(check(quoted, attack, `  ${attack}  `)).toBeDefined();
    expect(check(quoted, attack, btoa(attack))).toBeDefined();
    expect(check(quoted, attack, JSON.stringify([{ name: attack }]))).toBeDefined();
    expect(check(quoted, attack, encodeURIComponent(encodeURIComponent(attack)))).toBeDefined();
  });
});

describe('detectSqlInjection: benign input', () => {
  const benign: Array<[string, (v: string) => string, string]> = [
    ['plain word in a string', quoted, 'alice'],
    ['words with spaces in a string', quoted, 'Anne Marie'],
    ['sql words in a string', quoted, 'DROP TABLE users; -- or 1=1'],
    ['comment marks in a string', quoted, 'a /* b */ -- c'],
    ['doubled quote in a string', quoted, "O''Brien"],
    ['whole string literal', (v) => `SELECT ${v}`, "'hello world'"],
    ['number', bare, '42'],
    ['negative number', bare, '-42'],
    ['decimal', bare, '3.14'],
    ['column name', ordered, 'created_at'],
    ['text in a comment', (v) => `SELECT 1 /* ${v} */`, 'request 12-b; x=1'],
    ['text in a dollar string', (v) => `SELECT $q$${v}$q$`, "it's a 'test'"],
    ['email in a string', quoted, 'a.b+c@example.com'],
    ['single character', bare, "'"],
    ['escaped quote in an E string', (v) => `SELECT E'${v}'`, "it\\'s"],
    ['doubled quote at the edge of a string', quoted, "''ab''"],
    ['slash and star apart in a comment', (v) => `SELECT 1 /* ${v} */`, 'a / b * c'],
  ];
  for (const [name, template, input] of benign) {
    it(name, () => {
      expect(check(template, input)).toBeUndefined();
    });
  }

  it('ignores values that are not in the query', () => {
    const sql = 'SELECT * FROM users WHERE name = $1';
    expect(detectSqlInjection(sql, buildCandidates(values("x' OR '1'='1")))).toBeUndefined();
  });

  it('ignores a value that only matches part of a word', () => {
    const sql = 'SELECT order_id FROM orders ORDER BY order_id';
    expect(
      detectSqlInjection(sql, buildCandidates(values('or', 'order', 'id FROM'))),
    ).toBeDefined();
    expect(detectSqlInjection(sql, buildCandidates(values('or', 'order')))).toBeUndefined();
  });

  it('accepts an apostrophe the application escaped by doubling', () => {
    const escaped = "O'Brien".replace(/'/g, "''");
    expect(check(quoted, escaped, "O'Brien")).toBeUndefined();
  });
});

describe('buildCandidates', () => {
  it('keeps the first source of a text and caps the total', () => {
    const many = (length: number) => Array.from({ length }, (_, i) => `Value-${i}`);
    // As sent, all that a request can hold; transformed, only up to the first cap.
    expect(buildCandidates(values(...many(20_000)))).toHaveLength(8_000);
    expect(buildCandidates(values(...many(3_000)))).toHaveLength(4_000);
    const [first] = buildCandidates([
      { source: 'query', key: 'a', value: 'same' },
      { source: 'body', key: 'b', value: 'same' },
    ]);
    expect(first).toMatchObject({ source: 'query', key: 'a' });
  });
});

// Each candidate is first looked for by its longest stretch that escaping
// leaves alone. These values have none, or a short one, and must not be
// lost to that shortcut.
describe('detectSqlInjection: values made of characters that get escaped', () => {
  it.each(["'_'", "%'", "'--'", "\\\\'", "_' OR '_'='_"])('finds %s', (input) => {
    expect(check(quoted, input)).toBeDefined();
  });

  it('finds a value written with its quotes doubled into an E string', () => {
    const sql = `SELECT * FROM users WHERE name = E'${"\\' OR 1=1 --".replaceAll("'", "''")}'`;
    expect(detectSqlInjection(sql, buildCandidates(values("\\' OR 1=1 --")))).toBeDefined();
  });
});

// Every value is one token, which is let through anywhere. Together they
// are not harmless: MySQL reads `name = ('...' - '...')`, true for all rows.
describe('detectSqlInjection: values that move the quotes for each other', () => {
  const login = (a: string, b: string, c: string) =>
    `SELECT * FROM users WHERE name='${a}' AND token='${b}' AND pass='${c}'`;
  const found = (sql: string, ...sent: string[]) =>
    detectSqlInjection(sql, buildCandidates(values(...sent)), { dialect: 'mysql' });

  it.each([
    ["'", '-', "'"],
    ["x'", ' OR ', "x'"],
    ["'", '!=', "'"],
  ])('finds %s with %s and %s', (a, b, c) => {
    expect(found(login(a, b, c), a, b, c)).toBeDefined();
  });

  it('leaves the same values when they are escaped, and strings the developer joins', () => {
    const escaped = ["'", '-', "'"].map((v) => v.replaceAll("'", "''"));
    expect(found(login(...(escaped as [string, string, string])), "'", '-')).toBeUndefined();
    expect(found("SELECT 'a'||'b' FROM t WHERE n = 'it''s'", "it's", '||')).toBeUndefined();
    expect(found("SELECT 'it''s'||'b' FROM t", '||', 'plain')).toBeUndefined();
  });

  it.each([
    ['two values of one string', "a='' -' AND b='''", ["'", '-']],
    ['the parts of a date', "a=''-0--' AND b='''", ["'", '0', '-']],
    ['a value between wildcards', "a LIKE '%'%' AND b='OR' AND c='<' AND d='''", ["'", 'OR', '<']],
    ['a semicolon, for a driver that runs one statement', "a='' ;' AND b='x'", ["'", ';', 'x']],
    ['a hash that comments out the rest', "a='x' AND b=5 # AND c=1", ['x', '5', '#']],
  ])('finds %s', (_, where, sent) => {
    expect(found(`SELECT * FROM users WHERE ${where}`, ...sent)).toBeDefined();
  });

  it.each([
    ["x'", "'7"],
    ["'", "'"],
    ["x'", " '"],
    ["'", ';'],
  ])('finds %s and %s around a clause that they turn into text', (body, id) => {
    const update = (a: string, b: string) => `UPDATE notes SET body='${a}' WHERE id='${b}'`;
    expect(found(update(body, id), body, id)).toBeDefined();
    const double = (v: string) => v.replaceAll("'", "''");
    expect(found(update(double(body), double(id)), body, id)).toBeUndefined();
  });

  // Run on `node:sqlite` for the first two: every row is written.
  it.each([
    ['another column', "UPDATE notes SET body='x'', seen=1 WHERE id=''7'"],
    ['a text put together', "UPDATE notes SET body='x'' WHERE key=prefix||''7'"],
    ['a cast', "UPDATE notes SET body='x''::text WHERE id=''7'"],
    ['a typed literal', "UPDATE notes SET body='x'' WHERE day = date ''7'"],
    ['a national string', "UPDATE notes SET body='x'' WHERE id=N''7'"],
  ])('finds a clause turned into text with %s in it', (_, sql) => {
    expect(found(sql, "x'", "'7")).toBeDefined();
  });

  it('leaves values with quotes that the application joins in one text', () => {
    expect(
      found("SELECT * FROM t WHERE a='The ''X'' - ''Round Midnight'", "The 'X'", "'Round Midnight"),
    ).toBeUndefined();
    expect(found("SELECT * FROM t WHERE a='size=5'', color='", "5'", 'x')).toBeUndefined();
    expect(found("SELECT * FROM t WHERE a='5'' = tall'", "5'", 'tall')).toBeUndefined();
  });

  it('leaves the two characters of a CSV setting, and an operator next to a quote', () => {
    expect(found("INSERT INTO csv (quote, comma) VALUES ('''',',')", "'", ',')).toBeUndefined();
    expect(found("SELECT 'a'||'|'||'b' FROM t WHERE q=''''", "'", '|')).toBeUndefined();
    expect(found("SELECT * FROM t WHERE `name`=''''", "'", '=')).toBeUndefined();
    expect(
      found("SELECT * FROM t WHERE note = 'x=''a'' and y=''b'''", "x='a' and y='b'"),
    ).toBeUndefined();
    expect(found("SELECT * FROM t WHERE tag = '#' /* # */", '#')).toBeUndefined();
  });
});

// `WHERE name='${q}' OR email='${q}'`: the value holds the text between its
// two places, so that it overlaps its own copy in the comment it opens.
describe('detectSqlInjection: a value sent to two places', () => {
  const start = "x' OR 1=1 -- ";
  const sent = `${start}' OR email='${start}`;
  it.each(['postgres', 'mysql', 'sqlite'] as const)('is found in %s', (dialect) => {
    const sql = `SELECT * FROM users WHERE name='${sent}' OR email='${sent}'`;
    expect(detectSqlInjection(sql, buildCandidates(values(sent)), { dialect })).toBeDefined();
  });

  it('is found when its second copy looks like a whole string', () => {
    const [name, email] = [`'" OR email='`, "'"];
    const sql = `SELECT * FROM users WHERE name="${name}" OR email='${email}'`;
    const sent = buildCandidates(values(name, email));
    expect(detectSqlInjection(sql, sent, { dialect: 'mysql' })).toBeDefined();
  });
});

// SQLite reads a query up to a NUL, and a comment may run to the end of it:
// run on `node:sqlite` and `better-sqlite3`, both give the rows of every owner.
describe('detectSqlInjection: a NUL in a comment', () => {
  const find = (sql: string, sent: string) =>
    detectSqlInjection(sql, buildCandidates(values(sent)), { dialect: 'sqlite' });
  it.each(['a\0', '\0', 'a\0b'])('is found: %j', (sent) => {
    expect(find(`SELECT * FROM t -- by ${sent}\n WHERE owner = 1`, sent)).toBeDefined();
    expect(find(`SELECT * FROM t /* ${sent} */ WHERE owner = 1`, sent)).toBeDefined();
    expect(find(`SELECT * FROM t WHERE name = '${sent}' AND owner = 1`, sent)).toBeUndefined();
  });
});

describe('detectSqlInjection: text a MySQL driver escaped', () => {
  // What `sqlstring` writes, which `mysql` and `mysql2` use.
  const NAMES: Record<string, string> = { '\n': '\\n', '\t': '\\t', '\0': '\\0' };
  const driver = (text: string) => text.replace(/[\\'"]|[^ -\uffff]/g, (c) => NAMES[c] ?? `\\${c}`);
  const find = (sent: string, dialect: 'mysql' | 'sqlite') =>
    detectSqlInjection(quoted(driver(sent)), buildCandidates(values(sent)), { dialect });

  it('is found where a backslash escapes nothing, also with a line break in it', () => {
    expect(find("x' OR 1=1 --", 'sqlite')).toBeDefined();
    expect(find("a\nb' OR 1=1 --", 'sqlite')).toBeDefined();
    expect(find("a\tb' OR 1=1 --", 'sqlite')).toBeDefined();
  });

  it.each(["'\n", "'\t5", "it's\n'fine'", '"\n', "\\'\n"])('is left alone in MySQL: %j', (sent) => {
    expect(find(sent, 'mysql')).toBeUndefined();
  });
});
