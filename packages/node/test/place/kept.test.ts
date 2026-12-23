import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sourceOf } from '../../src/sinks/place/source.ts';

// What an event may cost, and an application that has pengesa in its own bundle.

const INSTALL = join(import.meta.dirname, '..', '..', 'src', 'index.ts');
const headOf = (from: string) => `import { execSync } from 'node:child_process';
import { guardJob, install, untrusted } from ${JSON.stringify(from)};
`;
const SETUP = `
const seen = [];
const errors = [];
install(
  { mode: 'monitor' },
  {
    log: false,
    onError: (error) => errors.push(String(error)),
    sinks: [{ name: 'test', write: ({ findings: [{ at }] }) => void seen.push(at ?? null) }],
  },
);
`;
let app: string;
beforeAll(() => {
  app = realpathSync(mkdtempSync(join(tmpdir(), 'pengesa-kept-')));
  mkdirSync(join(app, 'dist'));
  writeFileSync(join(app, 'package.json'), '{"type":"module"}');
});
afterAll(() => rmSync(app, { recursive: true, force: true }));

function run(file: string): unknown {
  const { stdout, stderr } = spawnSync(process.execPath, [join(app, file)], {
    cwd: app,
    encoding: 'utf8',
  });
  const line = stdout.split('\n').find((text) => text.startsWith('{'));
  if (!line) throw new Error(`nothing told: ${stdout}${stderr}`);
  return JSON.parse(line);
}

describe('what is known of a place is kept', () => {
  it('also that its map cannot be read, which is told once', () => {
    writeFileSync(join(app, 'broken.js.map'), '{"version":3,"sour');
    writeFileSync(
      join(app, 'broken.js'),
      `${headOf(pathToFileURL(INSTALL).href)}${SETUP}
guardJob('nightly', () => {
  for (let i = 0; i < 5; i++) execSync(\`echo \${untrusted('x; echo ' + i)}\`);
})();
console.log(JSON.stringify({ seen, errors: errors.length }));
`,
    );
    expect(run('broken.js')).toEqual({ seen: [null, null, null, null, null], errors: 1 });
  });
});

it.each([
  ['no root', undefined, 'src/a.ts'],
  ['a root of null, as some tools write it', null, 'src/a.ts'],
  ['a folder', '../lib/', 'src/a.ts'],
  ['an address', 'https://git.test/app/', undefined],
])('a source is where its map says: %s', (_name, sourceRoot, name) => {
  const file = join(app, 'dist', 'a.js');
  const map = { version: 3, sources: ['../src/a.ts'], sourcesContent: ['list()'], names: [] };
  writeFileSync(`${file}.map`, JSON.stringify({ ...map, mappings: 'AAAA', sourceRoot }));
  const found = sourceOf({ file, line: 1, column: 1 }, new Map());
  if (typeof found !== 'object') throw new Error('no source');
  const inApp = found.file.startsWith(app) ? found.file.slice(app.length + 1) : undefined;
  expect(inApp?.replaceAll('\\', '/')).toBe(name);
});

describe('an application with pengesa in its bundle and no map', () => {
  it('names no line, and not that of the file that loads the bundle', async () => {
    writeFileSync(
      join(app, 'entry.js'),
      `${headOf(INSTALL)}${SETUP}
export const list = guardJob('list', (name) => execSync(\`echo \${untrusted(name)}\`));
export { seen };
`,
    );
    const bundle = await rolldown({
      input: join(app, 'entry.js'),
      external: [/^node:/],
      platform: 'node',
    });
    await bundle.write({ file: join(app, 'dist', 'app.js'), format: 'esm' });
    writeFileSync(
      join(app, 'server.js'),
      `import { list, seen } from './dist/app.js';
list('x; echo y');
console.log(JSON.stringify({ seen }));
`,
    );
    expect(run('server.js')).toEqual({ seen: [null] });
  });
});
