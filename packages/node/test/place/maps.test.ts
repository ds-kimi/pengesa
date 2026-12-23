import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// An application built into one minified file, started with plain Node: what
// the event names is a line of the source, by the map beside the file.

const INSTALL = pathToFileURL(join(import.meta.dirname, '../../src/index.ts')).href;
const DB = `import { execSync } from 'node:child_process';

export function list(folder) {
  const command = \`echo \${folder}\`;
  return execSync(command).toString();
}
`;
const MAIN = `import { guardJob, install, untrusted } from ${JSON.stringify(INSTALL)};
import { list } from './lib/list.js';

const show = ({ findings: [{ at, via }] }) => console.log(JSON.stringify({ at, via }));
install({ mode: 'monitor' }, { log: false, sinks: [{ name: 'test', write: show }] });
guardJob('nightly', () => {
  list(untrusted('x; echo y'));
})();
`;
let app: string;

beforeEach(() => {
  app = realpathSync(mkdtempSync(join(tmpdir(), 'pengesa-place-')));
  mkdirSync(join(app, 'src', 'lib'), { recursive: true });
  writeFileSync(join(app, 'package.json'), '{"type":"module"}');
  writeFileSync(join(app, 'src', 'lib', 'list.js'), DB);
  writeFileSync(join(app, 'src', 'main.js'), MAIN);
});
afterEach(() => rmSync(app, { recursive: true, force: true }));

async function build(sourcemap: boolean, dir = 'dist'): Promise<string> {
  const bundle = await rolldown({
    input: join(app, 'src', 'main.js'),
    external: [/^node:/, INSTALL],
    platform: 'node',
  });
  await bundle.write({ dir: join(app, dir), format: 'esm', minify: true, sourcemap });
  return join(app, dir, 'main.js');
}

function run(file: string, cwd = app, flags: string[] = []): unknown {
  const { stdout, stderr } = spawnSync(process.execPath, [...flags, file], {
    cwd,
    encoding: 'utf8',
  });
  const line = stdout.split('\n').find((text) => text.startsWith('{'));
  if (!line) throw new Error(`no event: ${stdout}${stderr}`);
  return JSON.parse(line);
}

const AT = 'src/lib/list.js:5';
const RIGHT = { at: AT, via: ['src/main.js:8'] };

// The minifier writes `list` into the function that calls it, so line 7 is in no stack.
describe('the line that made the call, in a built application', () => {
  it('is that of the source as it runs', () => {
    expect(run(join(app, 'src', 'main.js'))).toEqual({
      at: AT,
      via: ['src/main.js:7', 'src/main.js:8'],
    });
  });

  it('is found by the map beside the file, with source maps on in Node or not', async () => {
    const file = await build(true);
    expect(run(file)).toEqual(RIGHT);
    expect(run(file, app, ['--enable-source-maps'])).toEqual(RIGHT);
  });

  it('is found when only the build was deployed', async () => {
    const file = await build(true);
    rmSync(join(app, 'src'), { recursive: true });
    expect(run(file)).toEqual(RIGHT);
  });

  it('shows the files read to find it to no detector', async () => {
    const watch = `, detectors: [{ id: 'app.files', on: 'file', jobs: true, why: 'x', check: ({ call }) => void console.error('READ', call.path) }]`;
    writeFileSync(join(app, 'src', 'main.js'), MAIN.replace(', sinks', `${watch}, sinks`));
    const { stderr } = spawnSync(process.execPath, [await build(true)], {
      cwd: app,
      encoding: 'utf8',
    });
    expect(stderr).not.toContain('READ');
  });

  it('is not told without a map', async () => {
    expect(run(await build(false))).toEqual({});
  });

  it('is that of the source that was built, changed since then or not', async () => {
    const file = await build(true);
    writeFileSync(join(app, 'src', 'lib', 'list.js'), `\n\n\n\n${DB}`);
    expect(run(file)).toEqual(RIGHT);
  });

  it('is not told when the map cannot be read', async () => {
    const file = await build(true);
    writeFileSync(`${file}.map`, '{"version":3,"sour');
    expect(run(file)).toEqual({});
  });

  it('holds no path of the machine, wherever the process was started', async () => {
    const file = await build(true);
    expect(run(file, parse(app).root)).toEqual(RIGHT);
    expect(run(file, join(app, 'dist'))).toEqual({});
  });
});
