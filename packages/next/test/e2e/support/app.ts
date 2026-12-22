import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repo = join(import.meta.dirname, '..', '..', '..', '..', '..');
const shell = process.platform === 'win32';

/** Runs a command and returns what it printed, stdout and stderr together. */
function run(
  command: string,
  args: string[],
  cwd: string,
  env: Record<string, string> = {},
): string {
  const result = spawnSync(command, args, {
    cwd,
    shell,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', ...env },
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed:\n${output}`);
  return output;
}

export interface BuiltApp {
  dir: string;
  /** What `next build` printed. */
  buildLog: string;
  remove(): void;
}

export interface BuildOptions {
  /** A fixture whose files are laid over the first one. */
  overlay?: string;
  /** Files of the first fixture to leave out, relative to it. */
  without?: string[];
  /** Environment of `next build`. */
  env?: Record<string, string>;
}

const fixtures = join(repo, 'packages', 'next', 'test', 'fixtures');
const notBuilt = (source: string) => !/[\\/](?:node_modules|\.next)(?:[\\/]|$)/.test(source);

/** Copies the fixture, and the overlay over it, to `dir`. */
function copyFixture(fixture: string, dir: string, options: BuildOptions): void {
  cpSync(resolve(fixtures, fixture), dir, { recursive: true, filter: notBuilt });
  for (const file of options.without ?? []) rmSync(join(dir, file), { force: true });
  if (options.overlay)
    cpSync(join(fixtures, options.overlay), dir, { recursive: true, filter: notBuilt });
}

/**
 * Builds a fixture the way a user would get it: the published package is
 * packed into a tarball, the fixture is copied outside the repo, the tarball
 * is installed there with npm next to the real framework, and the app is
 * built for production. `fixture` is a folder of `test/fixtures`, or an
 * absolute path.
 */
export function buildApp(fixture: string, options: BuildOptions = {}): BuiltApp {
  const work = mkdtempSync(join(tmpdir(), 'pengesa-e2e-'));
  run('pnpm', ['pack', '--pack-destination', work], join(repo, 'packages', 'pengesa'));
  const tarball = readdirSync(work).find((file) => file.endsWith('.tgz'));
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  const dir = join(work, 'app');
  copyFixture(fixture, dir, options);
  const manifestPath = join(dir, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    dependencies: Record<string, string>;
  };
  manifest.dependencies.pengesa = `file:../${tarball}`;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  run('npm', ['install', '--no-audit', '--no-fund'], dir);
  const buildLog = run('npm', ['run', 'build'], dir, options.env);
  return { dir, buildLog, remove: () => rmSync(work, { recursive: true, force: true }) };
}
