import { describe, expect, it } from 'vitest';
import {
  buildCandidates,
  type CorpusCase,
  detectSqlInjection,
  normalizeRequest,
  pathSegments,
  queryShape,
  type SqlCheckOptions,
  type SqlDialect,
  writtenForms,
} from '../packages/core/src/index.ts';
import { ATTEMPTS } from '../packages/core/test/differential/attempts.ts';
import { CONTEXTS } from '../packages/core/test/differential/contexts.ts';
import { DIALECT_ATTEMPTS } from '../packages/core/test/differential/dialect-attempts.ts';
import { MYSQL_CONTEXTS } from '../packages/core/test/differential/mysql-contexts.ts';
import { SQLITE_CONTEXTS } from '../packages/core/test/differential/sqlite-contexts.ts';
import { loadCorpus } from './support/corpus.ts';

// What a query shape is worth against injection: every query of the corpus
// that `sqli.sink` stops has a shape the same code never gives with a plain
// value in that place.

type SqlCall = Extract<NonNullable<CorpusCase['sink']>, { kind: 'sql' }>;

// Attacks made of several values. With one of them replaced, the others still
// break the query, so the query of plain values is written out.
const PLAIN = new Map([
  ['sqli-x-024', "SELECT * FROM users WHERE name='1' AND token='1' AND pass='1'"],
  ['sqli-x-028', "SELECT * FROM users WHERE name='11' AND pass='1'"],
  ['sqli-x-029', "UPDATE notes SET body='1' WHERE id='1'"],
  ['sqli-x-030', "SELECT * FROM users WHERE name='11' AND pass='1'"],
  ['sqli-x-032', "UPDATE notes SET body='1', seen=1 WHERE id='1'"],
]);

/** The attack's query, and the same query with `1` where the attack stood. */
function shapesOf(entry: CorpusCase, call: SqlCall) {
  const request = normalizeRequest(entry.request);
  const candidates = buildCandidates([...request.values, ...pathSegments(request.rawPath)]);
  const text = detectSqlInjection(call.argument, candidates, call)?.candidate.text ?? '';
  const form = writtenForms(text).find((written) => call.argument.includes(written)) ?? '';
  const normal = PLAIN.get(entry.id) ?? (form && call.argument.replace(form, () => '1'));
  return {
    attack: queryShape(call.argument, call.dialect, call),
    normal: queryShape(normal, call.dialect, call),
  };
}

/** The attempts `sqli.sink` stops that leave the shape as it was, as `context: value`. */
function unmoved(
  dialect: SqlDialect,
  contexts: typeof CONTEXTS,
  attempts: readonly string[],
): string[] {
  const same = new Set<string>();
  for (const context of contexts) {
    const { backslashEscapes = dialect === 'mysql' } = context;
    const options: SqlCheckOptions = { dialect, backslashEscapes };
    const shape = (sql: string) => queryShape(sql, dialect, options);
    const normal = new Set(context.baselines.map((value) => shape(context.template(value))));
    for (const value of attempts) {
      const sql = context.template(context.escape?.(value) ?? value);
      const candidates = buildCandidates([{ source: 'query', key: 'q', value }]);
      if (!detectSqlInjection(sql, candidates, options)) continue;
      const read = shape(sql);
      if (read !== undefined && normal.has(read)) same.add(`${context.id}: ${value}`);
    }
  }
  return [...same];
}

describe('query shapes against injection', () => {
  it('change with every attack of the corpus that the sink rule stops', () => {
    let seen = 0;
    for (const entry of loadCorpus()) {
      if (entry.sink?.kind !== 'sql' || entry.expect.sink !== 'block') continue;
      const { attack, normal } = shapesOf(entry, entry.sink);
      expect(normal, entry.id).toBeTruthy();
      expect(attack, entry.id).not.toBe(normal);
      seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(50);
  });

  // The values that change the query and leave its shape alone. They write
  // the rest of the query again as it was, add to a list, or add a comment.
  it('stay the same for these bypass attempts only', () => {
    const same = unmoved('postgres', CONTEXTS, ATTEMPTS.values);
    const rewritten = "x' AND email = 'a' --";
    expect(same.sort()).toEqual(
      [
        `string: ${rewritten}`,
        `like: ${rewritten}`,
        `e-string: ${rewritten}`,
        `scs-off/string: ${rewritten}`,
        'in-list: 1,2',
        'number: 1/**/',
        'in-list: 1/**/',
        'bare-text: 1/**/',
        'limit: 1/**/',
        'line-comment: --',
      ].sort(),
    );
  });

  // The same three kinds, and a placeholder nobody binds, which is no value.
  it.each([
    ['mysql', MYSQL_CONTEXTS],
    ['sqlite', SQLITE_CONTEXTS],
  ] as const)('%s: stay the same for no other kind of attempt', (dialect, contexts) => {
    const attempts = [...ATTEMPTS.values, ...DIALECT_ATTEMPTS.values];
    const comment = dialect === 'mysql' ? /^1(?:\/\*\*\/|#\n)$/ : /^1\/\*.*\*\/$/;
    const known = [/^x' AND email = 'a' --$/, /^1,2$/, /^(?:[?:@$]\w+|\$\w+\$)$/, comment];
    const others = unmoved(dialect, contexts, attempts).filter((entry) => {
      const value = entry.slice(entry.indexOf(': ') + 2);
      return !/^\S*comment\S*: /.test(entry) && !known.some((kind) => kind.test(value));
    });
    expect(others).toEqual([]);
  });
});
