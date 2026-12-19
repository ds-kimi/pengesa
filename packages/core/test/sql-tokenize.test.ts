import { describe, expect, it } from 'vitest';
import { type Token, tokenizePostgres } from '../src/index.ts';

function show(sql: string, options?: { backslashEscapes?: boolean }): string[] {
  return tokenizePostgres(sql, options)
    .filter((t) => t.kind !== 'space')
    .map((t) => `${t.kind}:${sql.slice(t.start, t.end)}`);
}

function inner(sql: string, token: Token): string {
  return sql.slice(token.innerStart, token.innerEnd);
}

describe('tokenizePostgres', () => {
  it('covers the query end to end without gaps', () => {
    const sql = 'SELECT a, "b" FROM t WHERE x = \'y\' AND z >= $1 -- done\n/* c */;\u0001';
    const tokens = tokenizePostgres(sql);
    let at = 0;
    for (const t of tokens) {
      expect(t.start).toBe(at);
      expect(t.end).toBeGreaterThan(t.start);
      at = t.end;
    }
    expect(at).toBe(sql.length);
  });

  it('splits words, numbers, parameters, operators and punctuation', () => {
    expect(show('SELECT id,n FROM t WHERE a>=$1 AND b=1.5e3')).toEqual([
      'word:SELECT',
      'word:id',
      'punct:,',
      'word:n',
      'word:FROM',
      'word:t',
      'word:WHERE',
      'word:a',
      'operator:>=',
      'param:$1',
      'word:AND',
      'word:b',
      'operator:=',
      'number:1.5e3',
    ]);
  });

  it('ends a number before a letter, so 1OR is two tokens', () => {
    expect(show('1OR 2')).toEqual(['number:1', 'word:OR', 'number:2']);
  });

  it('keeps a doubled quote inside the string', () => {
    const sql = "'O''Brien' x";
    const [s] = tokenizePostgres(sql);
    expect(inner(sql, s as Token)).toBe("O''Brien");
    expect(s?.closed).toBe(true);
  });

  it('treats a backslash as an escape only in E strings by default', () => {
    expect(show("'a\\' 1")).toEqual(["string:'a\\'", 'number:1']);
    expect(show("E'a\\' 1' 2")).toEqual(["string:E'a\\' 1'", 'number:2']);
    expect(show("'a\\' 1' 2", { backslashEscapes: true })).toEqual(["string:'a\\' 1'", 'number:2']);
  });

  it('reads string prefixes and unicode forms as one token', () => {
    expect(show("B'01' X'ff' N'x' U&'d\\0061t' U&\"d\"")).toEqual([
      "string:B'01'",
      "string:X'ff'",
      "string:N'x'",
      "string:U&'d\\0061t'",
      'quoted:U&"d"',
    ]);
  });

  it('reads dollar quoting with and without a tag', () => {
    const sql = "$$ it's $$ $fn$ a $$ b $fn$ $1";
    expect(show(sql)).toEqual(["string:$$ it's $$", 'string:$fn$ a $$ b $fn$', 'param:$1']);
    expect(show('a$b$ c')).toEqual(['word:a$b$', 'word:c']);
  });

  it('nests block comments and stops a line comment at the newline', () => {
    expect(show('1 /* a /* b */ c */ 2 -- x\n3')).toEqual([
      'number:1',
      'comment:/* a /* b */ c */',
      'number:2',
      'comment:-- x',
      'number:3',
    ]);
  });

  it('finds a comment that follows an operator directly', () => {
    expect(show('a=--x')).toEqual(['word:a', 'operator:=', 'comment:--x']);
    expect(show('1*/**/2')).toEqual(['number:1', 'operator:*', 'comment:/**/', 'number:2']);
  });

  it('marks strings and comments that never close', () => {
    for (const sql of ["'abc", '"abc', '/* abc', '$t$ abc']) {
      const tokens = tokenizePostgres(sql);
      expect(tokens).toHaveLength(1);
      expect(tokens[0]?.closed).toBe(false);
      expect(tokens[0]?.innerEnd).toBe(sql.length);
    }
  });

  it('treats non-ASCII characters as part of a word, as Postgres does', () => {
    expect(show('sélect\u00a0x')).toEqual(['word:sélect\u00a0x']);
  });

  it('never throws and stays linear on hostile input', () => {
    const hostile = `${"'".repeat(50_000)}${'/*'.repeat(50_000)}${'$a'.repeat(50_000)}`;
    const started = performance.now();
    expect(tokenizePostgres(hostile).length).toBeGreaterThan(0);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
