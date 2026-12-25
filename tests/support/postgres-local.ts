import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { Postgres } from './postgres.ts';

// Debian keeps `initdb` out of the PATH.
const USUAL = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/lib/postgresql/17/bin'];
const PROGRAMS = ['initdb', 'pg_ctl', 'psql'];

/** The folder that holds the programs of Postgres 17 or later, if this machine has one. */
export function localBin(): string | undefined {
  const dirs = [...(process.env.PATH ?? '').split(delimiter), ...USUAL];
  return dirs.find((dir) => {
    if (!dir || !PROGRAMS.every((name) => existsSync(join(dir, name)))) return false;
    const version = execFileSync(join(dir, 'pg_ctl'), ['--version'], { encoding: 'utf8' });
    return Number(/(\d+)/.exec(version)?.[1]) >= 17;
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

/** Starts a Postgres of this machine in a new folder, which `stop` removes. */
export async function startLocal(seed: string, serverArgs: string[]): Promise<Postgres> {
  const bin = localBin();
  if (!bin) throw new Error('no Docker, and no Postgres 17 on this machine');
  const root = mkdtempSync(join(tmpdir(), 'pengesa-pg-'));
  const [data, log, password] = ['data', 'log', 'password'].map((name) => join(root, name)) as [
    string,
    string,
    string,
  ];
  // On macOS the server refuses to start without a locale.
  const env = { ...process.env, LC_ALL: 'C', PGPASSWORD: 'pw' };
  const run = (name: string, args: string[], input?: string) =>
    execFileSync(join(bin, name), args, { encoding: 'utf8', stdio: 'pipe', input, env });
  const stop = () => {
    try {
      run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    } catch {
      // Already gone.
    }
    rmSync(root, { recursive: true, force: true });
  };
  try {
    writeFileSync(password, 'pw');
    // A password for every role, as in the Docker image: one the tests create can log in.
    const auth = ['--auth=scram-sha-256', `--pwfile=${password}`];
    run('initdb', ['-D', data, '-U', 'postgres', '-E', 'UTF8', '--no-sync', ...auth]);
    const port = await freePort();
    const own = ['-c', `port=${port}`, '-c', 'listen_addresses=127.0.0.1'];
    const all = [...own, '-c', 'unix_socket_directories=', '-c', 'fsync=off', ...serverArgs];
    const options = all.map((arg) => `'${arg}'`).join(' ');
    run('pg_ctl', ['-D', data, '-l', log, '-o', options, '-w', 'start']);
    const url = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
    run('psql', [url, '-v', 'ON_ERROR_STOP=1'], seed);
    return { url, stop };
  } catch (error) {
    const said = existsSync(log) ? readFileSync(log, 'utf8').slice(-2000) : '';
    stop();
    throw new Error(`Postgres did not start: ${error}\n${said}`);
  }
}
