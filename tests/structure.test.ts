import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript script without types
import { checkFile, checkFolders } from '../scripts/check-structure.mjs';

const fn = (name: string, body = 1) => `function ${name}() {\n${'  x();\n'.repeat(body)}}\n`;

describe('structure limits', () => {
  it('counts named functions and methods, not inline callbacks', () => {
    const named = Array.from({ length: 6 }, (_, i) => fn(`f${i}`)).join('');
    expect(checkFile('a.ts', named).problems).toEqual(['a.ts: 6 functions (max 5)']);
    const callbacks = `${fn('a')}${fn('b')}[1].map((x) => x);\n[2].forEach(function () {});\n`;
    expect(checkFile('b.ts', callbacks).problems).toEqual([]);
    const cls =
      'class A {\n  a() {}\n  b() {}\n  get c() { return 1; }\n  d = () => 1;\n  e() {}\n  f() {}\n}\n';
    expect(checkFile('c.ts', cls).problems).toEqual(['c.ts: 6 functions (max 5)']);
  });

  it('limits function and file length', () => {
    expect(checkFile('a.ts', fn('long', 29)).problems).toEqual([
      'a.ts:1: function of 31 lines (max 30)',
    ]);
    expect(checkFile('a.ts', fn('ok', 28)).problems).toEqual([]);
    const big = `${fn('a')}${'const x = 1;\n'.repeat(150)}`;
    expect(checkFile('a.ts', big).problems).toEqual(['a.ts: 153 lines (max 150)']);
  });

  it('exempts data-only files from the length and folder limits', () => {
    const data = `export const TABLE = {\n${'  a: 1,\n'.repeat(200)}};\n`;
    expect(checkFile('t.ts', data)).toEqual({ problems: [], isCode: false });
  });

  it('limits code files per folder, not counting index files', () => {
    const files = ['a', 'b', 'c', 'd', 'e', 'index'].map((n) => `p/src/${n}.ts`);
    expect(checkFolders(files)).toEqual([]);
    expect(checkFolders([...files, 'p/src/f.ts'])).toHaveLength(1);
    expect(checkFolders(['examples/app/a.ts', 'examples/app/b.ts'].concat(files))).toEqual([]);
    const site = (dir: string) => ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${dir}/${n}.tsx`);
    expect(checkFolders(site('website/app'))).toEqual([]);
    expect(checkFolders(site('website/components'))).toHaveLength(1);
  });
});
