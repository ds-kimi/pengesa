import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repo = join(import.meta.dirname, '..', '..', '..', '..', '..');
const shell = process.platform === 'win32';

function run(command: string, args: string[], cwd: string): void {
  try {
    execFileSync(command, args, { cwd, stdio: 'pipe', shell, env: { ...process.env, CI: '1' } });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    throw new Error(`${command} ${args.join(' ')} failed:\n${stdout ?? ''}\n${stderr ?? ''}`);
  }
}

export interface BuiltApp {
  dir: string;
  remove(): void;
}

/**
 * Builds a fixture the way a user would get it: the published package is
 * packed into a tarball, the fixture is copied outside the repo, the tarball
 * is installed there with npm next to the real framework, and the app is
 * built for production.
 */
export function buildApp(fixture: string): BuiltApp {
  const work = mkdtempSync(join(tmpdir(), 'pengesa-e2e-'));
  run('pnpm', ['pack', '--pack-destination', work], join(repo, 'packages', 'pengesa'));
  const tarball = readdirSync(work).find((file) => file.endsWith('.tgz'));
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  const dir = join(work, 'app');
  cpSync(join(repo, 'packages', 'next', 'test', 'fixtures', fixture), dir, {
    recursive: true,
    filter: (source) => !/[\\/](?:node_modules|\.next)(?:[\\/]|$)/.test(source),
  });
  const manifestPath = join(dir, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    dependencies: Record<string, string>;
  };
  manifest.dependencies.pengesa = `file:../${tarball}`;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  run('npm', ['install', '--no-audit', '--no-fund'], dir);
  run('npm', ['run', 'build'], dir);
  return { dir, remove: () => rmSync(work, { recursive: true, force: true }) };
}
