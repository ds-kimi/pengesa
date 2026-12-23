import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript script without types
import { DRAWINGS } from '../scripts/media/brand/drawings.mjs';
// @ts-expect-error plain JavaScript script without types
import { ICONS } from '../scripts/media/brand/formats/icons.mjs';
// @ts-expect-error plain JavaScript script without types
import { FORMATS } from '../scripts/media/brand/formats/index.mjs';
// @ts-expect-error plain JavaScript script without types
import { MARK_REACH } from '../scripts/media/brand/icons/draw.mjs';
// @ts-expect-error plain JavaScript script without types
import { COLOURS } from '../scripts/media/brand/tokens/data.mjs';
// @ts-expect-error plain JavaScript script without types
import { LINES, SLOGAN } from '../scripts/media/copy.mjs';

type Format = { file: string; width: number; height: number; draw: string; most?: number };
type Icon = { icon: { share: number }; round?: boolean; safe: number };

const root = join(import.meta.dirname, '..');
const brand = join(root, 'brand');
const formats = FORMATS as Format[];
const ending = (end: string) => formats.filter(({ file }) => file.endsWith(end));
const drawn = formats.filter(({ file }) => /\.(svg|css|json|html)$/.test(file));
const folders = [...new Set(drawn.map(({ file }) => dirname(file)))];
const files = readdirSync(brand, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
  .map((entry) =>
    join(entry.parentPath, entry.name)
      .slice(brand.length + 1)
      .replaceAll('\\', '/'),
  );

describe('brand kit', () => {
  it('has every file of the list of formats, and no other', () => {
    expect(files.sort()).toEqual([...formats.map(({ file }) => file), 'README.md'].sort());
  });

  // Folder by folder: drawn in one case, the whole kit nears the time a case may take.
  it.each(folders)(
    'commits the text files the scripts draw, with every word outlined: %s',
    (of) => {
      for (const format of drawn.filter(({ file }) => dirname(file) === of)) {
        const text = readFileSync(join(brand, format.file), 'utf8');
        expect(text === DRAWINGS.get(format.draw)(format), format.file).toBe(true);
        if (format.file.endsWith('.svg')) expect(text).not.toMatch(/<text|font-family/);
      }
    },
  );

  it('has each picture at the size the list says', () => {
    for (const { file, width, height } of ending('.png')) {
      const png = readFileSync(join(brand, file));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([width, height]);
    }
    for (const { file, width, height } of ending('.pdf')) {
      const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(
        readFileSync(join(brand, file), 'latin1'),
      );
      // A PDF counts 72 points to the inch, the list 96 pixels.
      expect(Math.abs(Number(box?.[1]) - width * 0.75), file).toBeLessThan(1);
      expect(Math.abs(Number(box?.[2]) - height * 0.75), file).toBeLessThan(1);
    }
  });

  it('keeps each picture as light as its platform asks', () => {
    for (const { file, most } of ending('.png').filter((format) => format.most)) {
      expect(readFileSync(join(brand, file)).length / 1000, file).toBeLessThan(most ?? 0);
    }
  });

  it('stays under 25 MB', () => {
    const bytes = files.map((file) => readFileSync(join(brand, file)).length);
    expect(bytes.reduce((sum, size) => sum + size, 0)).toBeLessThan(25 * 1024 * 1024);
  });

  it('keeps the mark inside the circle a system may cut', () => {
    for (const [name, { icon, round, safe }] of Object.entries(ICONS as Record<string, Icon>)) {
      if (round) expect(icon.share * MARK_REACH, name).toBeLessThan(safe / 2);
    }
  });

  it('has the colours of the site', () => {
    const css = readFileSync(join(root, 'website/styles/tokens.css'), 'utf8');
    type Colour = { hex: string; site: [string, 'light' | 'dark'] };
    for (const [name, { hex, site }] of Object.entries(COLOURS as Record<string, Colour>)) {
      const pair = new RegExp(`--${site[0]}: light-dark\\((#\\w+), (#\\w+)\\)`).exec(css);
      expect(pair?.[site[1] === 'light' ? 1 : 2], name).toBe(hex.toLowerCase());
    }
  });

  it('says in the press kit the slogan and each line beside it', () => {
    const press = readFileSync(join(root, 'docs/press.md'), 'utf8');
    expect(press).toContain(`> ${SLOGAN}`);
    for (const { text, use } of Object.values(LINES as Record<string, Record<string, string>>)) {
      expect(press).toContain(`| ${text} | ${use} |`);
    }
  });
});
