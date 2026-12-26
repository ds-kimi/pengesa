import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, expect, it } from 'vitest';
import { takenEarly } from '../src/settings/early.ts';

const SOURCE = fileURLToPath(new URL('../src/index.ts', import.meta.url));
const run = promisify(execFile);
const root = realpathSync(mkdtempSync(join(tmpdir(), 'pengesa-early-')));

afterEach(() => rmSync(root, { recursive: true, force: true }));

/** What a CommonJS app of these files says at start-up. */
async function started(files: Record<string, string>): Promise<string> {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  const { stdout } = await run(process.execPath, [join(root, 'app.cjs')], { cwd: root });
  return stdout;
}

const INSTALL = `const { install, hookReport } = require(${JSON.stringify(SOURCE)});
install({ mode: 'monitor' }, { status: false });
console.log('fs calls', hookReport().hooks.find(({ name }) => name === 'fs').calls);\n`;

it('names the files that took a function of Node before pengesa started', async () => {
  const said = await started({
    'app.cjs': `const { readFileSync } = require('fs');\nrequire('./lib/run.cjs');\nrequire('./node_modules/x/i.cjs');\n${INSTALL}const { rm } = require('fs');`,
    'lib/run.cjs': `const { exec, spawn: start } = require('node:child_process');`,
    'node_modules/x/i.cjs': `const { unlink } = require('fs');`,
  });
  expect(said).toContain('is not checked: app.cjs (readFileSync), lib/run.cjs (spawn).');
  // The files are read before the hooks, and make none of them active.
  expect(said).toContain('fs calls 0');
});

it.each(['.', `${root}/`, root.replaceAll('\\', '/')])(
  'finds them under root: %s',
  async (given) => {
    const install = INSTALL.replace(
      'status: false',
      `status: false, root: ${JSON.stringify(given)}`,
    );
    const said = await started({
      'app.cjs': `const { readFileSync } = require('fs');\n${install}`,
    });
    expect(said).toContain('is not checked: app.cjs (readFileSync).');
  },
);

it('and next to a file that is gone', async () => {
  const said = await started({
    'app.cjs': `const { rmSync } = require('fs');\nrequire('./gone.cjs');\nrmSync(__dirname + '/gone.cjs');\n${INSTALL}`,
    'gone.cjs': '',
  });
  expect(said).toContain('is not checked: app.cjs (rmSync).');
});

it('says nothing when pengesa came first, or when functions are read at the call', async () => {
  const said = await started({
    'app.cjs': `const fs = require('fs');\nconst { join } = require('path');\nrequire('./set-up.cjs');\nconst { readFile } = require('fs');\n`,
    'set-up.cjs': INSTALL,
  });
  expect(said).toContain('mode monitor');
  expect(said).not.toContain('not checked');
});

it('knows the ways to keep a function', () => {
  expect(takenEarly("const { promises: { open } } = require('fs')")).toEqual(['open']);
  expect(takenEarly("const { cp } = require('fs').promises")).toEqual(['cp']);
  expect(takenEarly("const { rm: remove } = require('fs/promises')")).toEqual(['rm']);
  expect(takenEarly("const read = require('fs').readFileSync;")).toEqual(['readFileSync']);
  const kept = "const fs = require('fs'), cp = require('node:child_process');\n";
  expect(takenEarly(`${kept}const read = promisify(fs.readFile);`)).toEqual(['readFile']);
  expect(takenEarly(`${kept}const { spawnSync } = cp;`)).toEqual(['spawnSync']);
  expect(takenEarly(`${kept}const { open } = fs.promises;`)).toEqual(['open']);
  expect(takenEarly(`${kept}const start = cp.spawn;`)).toEqual(['spawn']);
  expect(takenEarly("const { fork } = require('child_process')")).toEqual([]);
  expect(takenEarly("const { fork } = require('child_process')", true)).toEqual(['fork']);
  expect(takenEarly("const { Script } = require('vm')")).toEqual(['Script']);
  expect(takenEarly("require('fs').readFileSync('a')")).toEqual([]);
  // What TypeScript and bundlers make of a named import: read again at each call.
  const compiled = 'const fs_1 = require("fs");\n(0, fs_1.readFileSync)("a");';
  expect(takenEarly(compiled)).toEqual([]);
  expect(takenEarly("const { exec } = require('child_process')")).toEqual([]);
  expect(takenEarly("const { open } = require('./doors')")).toEqual([]);
});
