import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript script without types
import { brandSvgs } from '../scripts/media/brand/svg.mjs';
// @ts-expect-error plain JavaScript script without types
import { ONE_SENTENCE } from '../scripts/media/copy.mjs';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path));

// The assets are committed, so a script change that is not followed by
// `pnpm media` would leave the repository showing something else.
describe('brand and media', () => {
  it('commits the vectors the scripts draw, with every text outlined', () => {
    for (const [name, svg] of Object.entries(brandSvgs() as Record<string, string>)) {
      expect(read(`brand/${name}`).toString(), name).toBe(svg);
      expect(svg).not.toMatch(/<text|font-family/);
    }
  });

  it('says the same sentence in the package description', () => {
    const pkg = JSON.parse(read('packages/pengesa/package.json').toString());
    expect(pkg.description).toBe(ONE_SENTENCE);
  });

  it('describes every file in docs/media and keeps the GIF under 5 MB', () => {
    const readme = read('docs/media/README.md').toString();
    for (const file of readdirSync(join(root, 'docs/media'))) {
      if (file !== 'README.md') expect(readme, file).toContain(`\`${file}\``);
    }
    expect(statSync(join(root, 'docs/media/demo.gif')).size).toBeLessThan(5 * 1024 * 1024);
  });

  it('carries no tool or encoder strings in the media files', () => {
    for (const dir of ['brand', 'docs/media']) {
      for (const entry of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const bytes = readFileSync(join(entry.parentPath, entry.name)).toString('latin1');
        expect(bytes, entry.name).not.toMatch(/x264|Lavf|Lavc|Playwright|HeadlessChrome|Skia/i);
      }
    }
  });
});
