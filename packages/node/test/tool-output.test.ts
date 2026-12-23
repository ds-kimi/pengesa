import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// An MCP server on stdin and stdout breaks when anything else writes there.
const child = join(import.meta.dirname, 'support', 'tool-output-child.ts');

function outputs(how: string) {
  const { NODE_ENV: _runner, ...env } = process.env;
  const { stdout, stderr } = spawnSync(process.execPath, [child, how], { env, encoding: 'utf8' });
  return { stdout, told: stderr.split('guardTool: pengesa writes on stdout').length - 1 };
}

describe('guardTool() where stdout may belong to a protocol', () => {
  it.each(['default', 'late', 'line', 'sink'])(
    'says once that pengesa writes there: %s',
    (how) => {
      expect(outputs(how).told).toBe(1);
    },
    15_000,
  );

  it.each(['quiet', 'off'])(
    'says nothing, and writes nothing there, once pengesa is told not to: %s',
    (how) => {
      expect(outputs(how)).toEqual({ stdout: '', told: 0 });
    },
    15_000,
  );
});
