import { describe, expect, it } from 'vitest';
import { cell, markdown } from '../../src/forge/map/output/markdown.ts';
import type { ForgeMap, MapWay } from '../../src/forge/map/types.ts';

const TAG = '<img src=x onerror=alert(1)>';

const way: MapWay = {
  ...{ id: `GET /${TAG}`, kind: 'route', method: 'GET', path: `/${TAG}`, file: 'a.ts', line: 1 },
  ...{ calls: [], checks: [], files: ['a.ts'], answeredBy: `${TAG}[x](javascript:1)` },
};

const map: ForgeMap = {
  schema: 1,
  app: { name: TAG, frameworks: [] },
  read: { files: 1, lines: 1, tooLarge: [], stopped: false },
  ways: [way],
  proxies: [{ file: `a\`${TAG}/proxy.ts`, matcher: [], checks: [] }],
  ...{ shared: [], units: [], blind: [`Too large to read: ${TAG}[x](y).ts.`] },
};

describe('forge map --markdown', () => {
  it('shows the text of a repository as text', () => {
    const outsideCode = markdown(map).replace(/`[^`\n]*`/g, '');
    expect(outsideCode).not.toMatch(/(?<!\\)<img/);
    expect(outsideCode).not.toMatch(/(?<!\\)\[x/);
  });

  it('keeps the stars of two paths, as the report does', () => {
    const page = markdown({ ...map, blind: ['Not listed: /a/*, /b/*'] });
    expect(page).toContain(String.raw`/a/\*, /b/\*`);
  });

  it('keeps a name with a backslash before a | in its cell', () => {
    // GitHub reads a backslash and the character after it together.
    const left = cell('/a\\|b').replace(/\\./g, '');
    expect(left).not.toContain('|');
    expect(cell('/a|b')).toBe('/a\\|b');
  });
});
