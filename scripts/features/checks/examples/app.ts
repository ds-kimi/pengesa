import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from '../../list.ts';

export interface Ran {
  code: number | null;
  out: string;
}

/** An app with `files`, and the sources of this repository as its `pengesa`. */
function write(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-readme-'));
  const own = (entry: string) => pathToFileURL(join(root, `packages/pengesa/src/${entry}.ts`)).href;
  const all = {
    ...files,
    'node_modules/pengesa/package.json': JSON.stringify({
      ...{ name: 'pengesa', type: 'module', exports: { '.': './index.js', './*': './*.js' } },
    }),
    ...Object.fromEntries(
      ['index', 'next', 'node'].map((entry) => [
        `node_modules/pengesa/${entry}.js`,
        `export * from ${JSON.stringify(own(entry))};\n`,
      ]),
    ),
  };
  for (const [name, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

/** Runs a script of Node in an app of its own, which is removed after. */
export async function runIn(files: Record<string, string>, argv: string[]): Promise<Ran> {
  const dir = write(files);
  try {
    return await new Promise<Ran>((done, failed) => {
      const env = { ...process.env, NODE_ENV: 'production', NODE_NO_WARNINGS: '1' };
      const child = spawn(process.execPath, argv, { cwd: dir, env, timeout: 60_000 });
      let out = '';
      child.stdout.on('data', (text) => (out += text));
      child.stderr.on('data', (text) => (out += text));
      child.on('error', failed);
      child.on('close', (code) => done({ code, out }));
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const cli = (files: Record<string, string>, ...argv: string[]): Promise<Ran> =>
  runIn(files, [join(root, 'packages/cli/src/bin.ts'), ...argv]);
