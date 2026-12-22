import { describe, expect, it } from 'vitest';
import { checkCases, defineCases, defineDetector, stepsOf } from '../src/index.ts';

const sql = defineDetector({ id: 'app.a', on: 'sql', why: 'x', check: () => undefined });
const request = defineDetector({ id: 'app.b', on: 'request', why: 'x', check: () => undefined });
const url = '/a';

describe('defineCases', () => {
  it('takes the calls its detector looks at, and no other', () => {
    const one = { name: 'one', request: { url }, call: { text: 'SELECT 1' } };
    const cases = defineCases(sql, { attacks: [one], normal: [{ name: 'job', steps: [one] }] });
    expect(cases.detector).toBe(sql);
    expect(cases.normal.map(stepsOf)).toEqual([[one]]);
    defineCases(sql, {
      // @ts-expect-error a file is not a query
      attacks: [{ name: 'x', request: { url }, call: { path: '/etc/passwd' } }],
      // @ts-expect-error the call is what a `sql` detector looks at
      normal: [{ name: 'x', request: { url } }],
    });
    // @ts-expect-error a `request` detector has no call
    defineCases(request, { attacks: [one], normal: [] });
  });

  it.each<[string, unknown, string]>([
    ['no list', undefined, 'attacks must be a list'],
    ['no name', [{ request: { url } }], 'attacks[0]: name must say'],
    ['no steps', [{ name: 'a', steps: [] }], '"a": steps must hold'],
    ['no request', [{ name: 'a', call: { text: '' } }], 'needs either request or job'],
    ['both', [{ name: 'a', job: 'x', request: { url } }], 'needs either request or job'],
    ['a whole URL', [{ name: 'a', request: { url: 'https://a.test/' } }], 'must be a path like'],
    ['time running back', [{ name: 'a', request: { url }, after: -1 }], 'after must be'],
    ['a user that is an object', [{ name: 'a', request: { url }, user: { id: 1 } }], 'user must'],
    ['no call', [{ name: 'a', request: { url } }], 'call.text must be a text'],
  ])('says what is wrong with %s', (_, list, problem) => {
    expect(checkCases('sql', list, 'attacks')).toEqual([expect.stringContaining(problem)]);
  });
});
