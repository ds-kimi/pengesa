import { VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { run } from '../src/index.ts';

function capture() {
  const io = { stdout: '', stderr: '' };
  return {
    io,
    sink: { out: (t: string) => (io.stdout += t), err: (t: string) => (io.stderr += t) },
  };
}

describe('cli', () => {
  it('prints the version', async () => {
    const { io, sink } = capture();
    expect(await run(['version'], sink)).toBe(0);
    expect(io.stdout).toBe(`${VERSION}\n`);
  });

  it('fails on an unknown command', async () => {
    const { io, sink } = capture();
    expect(await run(['nope'], sink)).toBe(1);
    expect(io.stderr).toContain('Unknown command: nope');
  });
});
