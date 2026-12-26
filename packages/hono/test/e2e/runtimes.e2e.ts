import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bundle } from '../edge/bundle.ts';
import { EXPECTED } from '../edge/scenarios.ts';

// The Edge entry on Bun and Deno. Neither is installed on the machines this
// runs on: `npx` fetches each one for the run, and nothing is installed
// globally. The scenarios are the ones the workerd test runs.

// `npx` is a `.cmd` file on Windows, which only a shell starts.
const shell = process.platform === 'win32';
const dir = mkdtempSync(join(tmpdir(), 'pengesa-hono-runtimes-'));
const script = join(dir, 'scenarios.mjs');

beforeAll(async () => {
  writeFileSync(script, await bundle('console.log(JSON.stringify(await run()));'));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function runWith(command: string[]): Record<string, unknown> {
  const [bin, ...args] = command as [string, ...string[]];
  const ran = spawnSync(bin, args, { cwd: dir, shell, encoding: 'utf8', timeout: 300_000 });
  if (ran.status !== 0)
    throw new Error(`${command.join(' ')} failed:\n${ran.stdout}\n${ran.stderr}`);
  const line = ran.stdout.trim().split('\n').at(-1) ?? '';
  return JSON.parse(line) as Record<string, unknown>;
}

describe('pengesa/hono on other runtimes', () => {
  it('runs on Bun', () => {
    expect(runWith(['npx', '-y', 'bun', 'run', script])).toEqual(EXPECTED);
  }, 300_000);

  it('runs on Deno', () => {
    expect(runWith(['npx', '-y', 'deno', 'run', '--no-prompt', script])).toEqual(EXPECTED);
  }, 300_000);
});
