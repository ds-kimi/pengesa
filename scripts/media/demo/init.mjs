// `npx pengesa init` run for real on a copy of the demo shop without its
// instrumentation.ts, the state a new user starts from.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const SKIP = ['node_modules', '.next', '.pack', '.pengesa', 'instrumentation.ts'];

/** Returns the command and its output; the copy is deleted afterwards. */
export function recordInit(demo) {
  const copy = mkdtempSync(join(tmpdir(), 'pengesa-media-'));
  try {
    cpSync(demo, copy, {
      recursive: true,
      filter: (src) => !SKIP.includes(relative(demo, src)),
    });
    symlinkSync(join(demo, 'node_modules'), join(copy, 'node_modules'));
    const output = execFileSync('npx', ['pengesa', 'init'], { cwd: copy, encoding: 'utf8' });
    return { command: 'npx pengesa init', output: output.trim() };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
