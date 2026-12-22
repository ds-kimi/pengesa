import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// TypeScript with `moduleResolution: node`, which many Express projects still
// have, does not read `exports`: without these fields it finds no types. The
// compiler of this repository no longer has that setting, so the fields are
// compared with `exports`, which `pack.test.ts` holds to the tarball.

interface Entry {
  import?: { types: string };
  require?: { types: string; default: string };
}
const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as {
  main: string;
  types: string;
  typesVersions: Record<string, Record<string, string[]>>;
  exports: Record<string, Entry>;
};

it('gives a tool that does not read `exports` the same root entry', () => {
  expect(manifest.main).toBe(manifest.exports['.']?.require?.default);
  expect(manifest.types).toBe(manifest.exports['.']?.import?.types);
  // TypeScript sends `types` through the map as well: it has to stay itself.
  expect(manifest.typesVersions['*']?.['dist/*']).toEqual(['./dist/*']);
});

it('gives it the types of every other entry', () => {
  const pattern = manifest.typesVersions['*']?.['*']?.[0] ?? '';
  const entries = Object.entries(manifest.exports).filter(([, entry]) => entry.import);
  expect(entries.length).toBeGreaterThan(5);
  for (const [name, entry] of entries.filter(([name]) => name !== '.')) {
    expect(pattern.replace('*', name.slice(2))).toBe(entry.import?.types);
  }
});
