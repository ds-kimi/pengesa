import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

const repo = join(import.meta.dirname, '..', '..', '..', '..', '..');
const shell = process.platform === 'win32';

export interface Ran {
  status: number;
  output: string;
}

/** Runs a command without NODE_ENV, as a user's shell would, and returns what it printed. */
export function run(
  command: string,
  args: string[],
  cwd: string,
  env: Record<string, string> = {},
): Ran {
  const { NODE_ENV: _testRunner, ...base } = process.env;
  const result = spawnSync(command, args, {
    cwd,
    shell,
    encoding: 'utf8',
    env: { ...base, CI: '1', ...env },
  });
  return { status: result.status ?? -1, output: `${result.stdout ?? ''}\n${result.stderr ?? ''}` };
}

/** Like `run`, but throws with the output when the command fails. */
export function must(
  command: string,
  args: string[],
  cwd: string,
  env?: Record<string, string>,
): string {
  const ran = run(command, args, cwd, env);
  if (ran.status !== 0) throw new Error(`${command} ${args.join(' ')} failed:\n${ran.output}`);
  return ran.output;
}

/** A folder outside the repository with the published package packed into it. */
export function workspace(): { dir: string; tarball: string; remove(): void } {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-cli-e2e-'));
  must('pnpm', ['pack', '--pack-destination', dir], join(repo, 'packages', 'pengesa'));
  const tarball = readdirSync(dir).find((file) => file.endsWith('.tgz'));
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  return {
    dir,
    tarball: join(dir, tarball),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** Adds the packed tarball to the app's dependencies and installs everything with npm. */
export function installWith(
  app: string,
  tarball: string,
  extra: Record<string, string> = {},
): void {
  const path = join(app, 'package.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  manifest.dependencies = { ...manifest.dependencies, ...extra, pengesa: `file:${tarball}` };
  writeFileSync(path, JSON.stringify(manifest, null, 2));
  must('npm', ['install', '--no-audit', '--no-fund'], app);
}

/** Every file of the app outside `node_modules` and `.next`, with its content. */
export function sources(root: string, dir: string = root): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) Object.assign(files, sources(root, path));
    else files[relative(root, path).replaceAll(sep, '/')] = readFileSync(path, 'utf8');
  }
  return files;
}
