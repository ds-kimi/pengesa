import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { frameOf, stackText } from '../../src/sinks/place/stack.ts';

const SPACED = resolve('/app/my lib/db.js');
const limit = Error.stackTraceLimit;
const { prepareStackTrace } = Error;
afterEach(() => {
  Error.stackTraceLimit = limit;
  Error.prepareStackTrace = prepareStackTrace;
});

describe('a line of a stack', () => {
  it.each([
    ['at find (/app/lib/db.js:4:7)', '/app/lib/db.js', 4, 7],
    ['at async find (/app/lib/db.js:4:7)', '/app/lib/db.js', 4, 7],
    ['at /app/lib/db.js:4:7', '/app/lib/db.js', 4, 7],
    ['at async /app/lib/db.js:4:7', '/app/lib/db.js', 4, 7],
    ['at new Users (/app/my lib (old)/db.js:4:7)', '/app/my lib (old)/db.js', 4, 7],
    [`at Users.find [as run] (${pathToFileURL(SPACED)}:4:7)`, SPACED, 4, 7],
    ['at find (D:\\app\\lib\\db.js:4:7)', 'D:\\app\\lib\\db.js', 4, 7],
    ['at find (D:/app/lib/db.js:4:7)', 'D:/app/lib/db.js', 4, 7],
    [
      'at i (/app/.next/server/chunks/[root]__0~x._.js:1:181)',
      '/app/.next/server/chunks/[root]__0~x._.js',
      1,
      181,
    ],
  ])('%s', (line, file, row, column) => {
    expect(frameOf(line)).toEqual({ file, line: row, column });
  });

  it.each([
    'at node:internal/main/run_main_module:36:49',
    'at Module._compile (node:internal/modules/cjs/loader:1:1)',
    'at Array.map (<anonymous>)',
    'at async Promise.all (index 0)',
  ])('passes over %s', (line) => {
    expect(frameOf(line)).toBe('builtin');
  });

  // Each could be code of the application, so nothing after it may be told.
  it.each([
    'at eval (eval at run (/app/lib/run.js:3:5), <anonymous>:1:1)',
    'at find (webpack-internal:///(rsc)/./lib/db.ts:4:7)',
    'at find (lib/db.ts:4:7)',
    'at something else',
  ])('does not know %s', (line) => {
    expect(frameOf(line)).toBeUndefined();
  });
});

describe('taking the stack', () => {
  it('sees further than the limit of the application, and leaves it as it was', () => {
    Error.stackTraceLimit = 1;
    expect(stackText()?.split('\n').length).toBeGreaterThan(4);
    expect(Error.stackTraceLimit).toBe(1);
  });

  it('says nothing when the application makes something else of a stack', () => {
    Error.prepareStackTrace = (_error, sites) => sites;
    expect(stackText()).toBeUndefined();
  });
});
