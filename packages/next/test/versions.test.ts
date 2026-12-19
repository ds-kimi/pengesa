import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installedVersions } from '../src/versions.ts';

describe('installed versions', () => {
  it('reads the version of next installed next to the app', () => {
    const version = installedVersions(join(import.meta.dirname, '..')).next;
    expect(version).toMatch(/^16\.\d+\.\d+/);
  });

  it('reads the copy of the app at the root given, not its own', () => {
    const root = mkdtempSync(join(tmpdir(), 'pengesa-versions-'));
    try {
      mkdirSync(join(root, 'node_modules', 'next'), { recursive: true });
      writeFileSync(join(root, 'package.json'), '{}');
      writeFileSync(join(root, 'node_modules', 'next', 'package.json'), '{"version":"15.2.2"}');
      expect(installedVersions(root)).toEqual({ next: '15.2.2' });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
