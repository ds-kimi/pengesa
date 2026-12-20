import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERSION } from '../packages/core/src/version.ts';

describe('version', () => {
  it('is the published package version, so events and doctor name the release', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../packages/pengesa/package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
