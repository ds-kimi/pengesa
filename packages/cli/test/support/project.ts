import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { afterEach } from 'vitest';
import { run } from '../../src/index.ts';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A throwaway project folder holding `files` (path to content); removed after the test. */
export function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'pengesa-cli-'));
  made.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** Every file under `root` with its content, keyed by its `/` path, to compare before and after. */
export function snapshotFiles(root: string, dir: string = root): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) Object.assign(files, snapshotFiles(root, path));
    else files[relative(root, path).split(sep).join('/')] = readFileSync(path, 'utf8');
  }
  return files;
}

export interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs the CLI in `cwd` and returns its exit code and output. */
export const cli = (cwd: string, ...argv: string[]): Promise<Ran> => cliWith([], cwd, ...argv);

/** The same with somebody at the terminal who gives `answers` in turn, then says no. */
export async function cliWith(answers: boolean[], cwd: string, ...argv: string[]): Promise<Ran> {
  const io = { stdout: '', stderr: '' };
  const given = [...answers];
  const ask = async (question: string) => {
    io.stdout += question;
    return given.shift() ?? false;
  };
  const code = await run(
    argv,
    {
      out: (t: string) => (io.stdout += t),
      err: (t: string) => (io.stderr += t),
      ...(answers.length && { ask }),
    },
    cwd,
  );
  return { code, ...io };
}

export const json = (value: unknown): string => JSON.stringify(value, null, 2);

/** A package installed in `node_modules` at the given version. */
export const installed = (name: string, version: string): Record<string, string> => ({
  [`node_modules/${name}/package.json`]: json({ name, version }),
});
