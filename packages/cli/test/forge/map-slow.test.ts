import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { json, project } from '../support/project.ts';

// A repository that somebody else wrote must not hold the map: every file here
// took from ten seconds to forever, or ended it with an error.
const CALL = "fetch('https://a.test')";
const HEAD = `import express from 'express'; import { Pool } from 'pg'; import { Worker } from 'bullmq';
import { guardTool } from 'pengesa'; const app = express(); const db = new Pool();
app.get('/ok', () => ${CALL});\n`;
const SIZE = 180_000;
/** Far more than they take now, far less than they took. */
const ENOUGH = 8000;

function mapOf(files: Record<string, string>): { map: ForgeMap; ms: number } {
  const dependencies = { express: '1', pg: '1', bullmq: '1', pengesa: '1' };
  const root = project({ 'package.json': json({ dependencies }), ...files });
  const start = performance.now();
  return { map: buildMap(root, 'x'), ms: performance.now() - start };
}

const often = (text: string, size = SIZE) => text.repeat(Math.ceil(size / text.length));
const each = (size: number, one: (i: number) => string) =>
  Array.from({ length: size }, (_, i) => one(i)).join('');

const SHAPES: Readonly<Record<string, string>> = {
  'brackets that close nothing': '('.repeat(SIZE / 2) + ']'.repeat(SIZE / 2),
  'one bracket around thousands of names': `(${often('a as ')}b).c()`,
  'declarations with nothing between them': often('const a=b '),
  'one const with thousands of names': `const z=1${each(SIZE / 10, (i) => `,a${i}=1`)}`,
  'functions that call each other in a row': `app.get('/f', f0);${each(6000, (i) => `function f${i}(){f${i + 1}()}\n`)}function f6000(){${CALL}}`,
  'a class with thousands of objects': `class K { m(){${often('const o={a:1};this.o();')}} } app.get('/k', () => new K().m())`,
  'a query with one name thousands of times': `app.get('/q', () => { let a=1; db.query(${often('a,', SIZE / 2)}1); ${often('a.b;', SIZE / 2)} })`,
  'thousands of open blocks': `${'{'.repeat(SIZE / 4)}${often("q.get('/x',f);", SIZE / 2)}`,
  'thousands of server actions': often('function a(){"use server";b()}\n', SIZE * 2),
  'guards in guards in guards': `${'const a=new Worker("q",guardTool("n",a??'.repeat(900)}${')'.repeat(1800)}`,
  'functions that return the next one': often('this.areturn a()const {a,b}=m(){return ', 60_000),
};

describe('a file that is not friendly', () => {
  it.each(Object.keys(SHAPES))('%s: is read in a moment', (name) => {
    const { map, ms } = mapOf({ 'a.ts': HEAD + SHAPES[name] });
    expect(map.ways.map(({ id }) => id)).toContain('GET /ok');
    expect(ms).toBeLessThan(ENOUGH);
  });

  it.each([
    ['a name that is itself', 'var auth = auth; app.use(auth);'],
    ['two names for each other', 'const a = b, b = a; app.use(a);'],
    ['lists in lists', `app.get(${'['.repeat(20_000)}'/x'${']'.repeat(20_000)}, f);`],
    ['a value given thousands of names', `const a = ${'a = '.repeat(20_000)}1;`],
  ])('%s: does not end the map', (_, code) => {
    const { map } = mapOf({ 'a.ts': HEAD + code });
    expect(map.ways.map(({ id }) => id)).toContain('GET /ok');
  });
});

describe('files that lead to each other', () => {
  it('asks each once for a name they pass on with export *', () => {
    const files = [0, 1, 2, 3, 4, 5].map((i) => [
      `s${i}.ts`,
      `${each(6, (j) => `export * from './s${j}';\n`)}${i === 5 ? `export const last = () => ${CALL};` : ''}`,
    ]);
    const { map, ms } = mapOf({
      'a.ts': `${HEAD}import { last, none } from './s0'; app.get('/l', last); app.get('/n', none);`,
      ...Object.fromEntries(files),
    });
    expect(map.ways.map(({ id, calls }) => id + calls.length)).toEqual([
      'GET /l1',
      'GET /n0',
      'GET /ok1',
    ]);
    expect(ms).toBeLessThan(ENOUGH);
  });

  it('asks each tsconfig once, however often one extends another', () => {
    const parents = [...Array(40).fill('./tsconfig.json'), './base.json', './other.json'];
    const { map, ms } = mapOf({
      'a.ts': `${HEAD}import { run } from '@/run'; app.get('/r', run);`,
      'src/run.ts': `export const run = () => ${CALL};`,
      'tsconfig.json': json({ extends: parents }),
      'other.json': json({ extends: parents }),
      'base.json': json({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    });
    expect(map.ways.find(({ id }) => id === 'GET /r')?.calls).toHaveLength(1);
    expect(ms).toBeLessThan(ENOUGH);
  });
});

describe('a database behind many wrappers', () => {
  it('is known from near, whoever asked from far away first', () => {
    const wrappers = each(8, (i) => `const f${i} = () => { return f${i + 1}(); };\n`);
    const { map } = mapOf({
      'a.ts': `${HEAD}${wrappers}const f8 = () => new Pool();
app.get('/far', () => f0().query(q)); app.get('/near', () => f4().query(q));`,
    });
    expect(map.ways.find(({ id }) => id === 'GET /near')?.calls).toHaveLength(1);
  });
});
