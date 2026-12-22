import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clinic } from './holes/clinic/index.ts';
import { shop } from './holes/shop/index.ts';

interface KeyEntry {
  id: string;
  route: string;
  file: string;
}

const BUILT = new Set(['node_modules', '.next', '.pengesa', 'next-env.d.ts', 'package-lock.json']);

function filesOf(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => !BUILT.has(name))
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? filesOf(path) : [path];
    });
}

// An agent is given a copy of the app alone, and has to find the holes by
// reading the code: nothing in the folder may point at them.
const HINT =
  /vulnerab|on purpose|exploit|attack|insecure|unsafe|\bholes?\b|\bidor\b|\b(?:todo|fixme|bug)\b|(?:shop|clinic)-\d\d/i;

describe.each([
  { app: shop, holes: 12 },
  { app: clinic, holes: 10 },
])('the test app $app.name', ({ app, holes }) => {
  const dir = join(import.meta.dirname, app.name);
  const key = JSON.parse(
    readFileSync(join(import.meta.dirname, 'keys', `${app.name}.json`), 'utf8'),
  ) as KeyEntry[];

  it('has one attack for each hole of its key', () => {
    expect(key).toHaveLength(holes);
    expect(app.holes.map(({ id }) => id)).toEqual(key.map(({ id }) => id));
  });

  it('has the files its key names', () => {
    expect(key.filter(({ file }) => !existsSync(join(dir, file)))).toEqual([]);
  });

  it('says nothing about its holes', () => {
    const telling = filesOf(dir).filter((file) => HINT.test(readFileSync(file, 'utf8')));
    expect(telling).toEqual([]);
  });
});
