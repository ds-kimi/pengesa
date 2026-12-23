import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript script without types
import { DRAWINGS } from '../scripts/media/brand/drawings.mjs';
// @ts-expect-error plain JavaScript script without types
import { FORMATS } from '../scripts/media/brand/formats/index.mjs';
// @ts-expect-error plain JavaScript script without types
import { contrast } from '../scripts/media/brand/guide/contrast.mjs';
// @ts-expect-error plain JavaScript script without types
import { RED } from '../scripts/media/brand/mark.mjs';
// @ts-expect-error plain JavaScript script without types
import { safeBox } from '../scripts/media/brand/surfaces/index.mjs';
// @ts-expect-error plain JavaScript script without types
import { THEMES } from '../scripts/media/brand/surfaces/themes.mjs';

type Format = { file: string; width: number; height: number; draw: string; theme?: string };
type Theme = Record<'ground' | 'text' | 'quiet' | 'chip' | 'chipText', string>;

const formats = FORMATS as Format[];
const surfaces = formats.filter((f) => f.draw === 'surface' && f.file.endsWith('.svg'));
const places = [...new Set(surfaces.map(({ file }) => dirname(file)))];
const themes = THEMES as Record<string, Theme>;

/** Outlined words: absolute curves in the colour of the text, unlike cloth and lozenges. */
function pointsOfWords(svg: string, colour: string): [number, number][] {
  const words = [...svg.matchAll(/<path fill="(#\w+)" d="(M[^"]*[LCQ][^"]*)"/g)];
  return words
    .filter(([, fill]) => fill === colour)
    .flatMap(([, , d]) => [...(d ?? '').matchAll(/(-?[\d.]+)[ ,]?(-?[\d.]+)/g)])
    .map(([, x, y]) => [Number(x), Number(y)]);
}

describe('surfaces of the brand kit', () => {
  it('can be read: WCAG AA for words, 3:1 for the mark', () => {
    for (const [name, theme] of Object.entries(themes)) {
      expect(contrast(theme.text, theme.ground), name).toBeGreaterThan(4.5);
      expect(contrast(theme.quiet, theme.ground), name).toBeGreaterThan(4.5);
      expect(contrast(theme.chipText, theme.chip), name).toBeGreaterThan(4.5);
      expect(contrast(RED, theme.ground), name).toBeGreaterThan(3);
    }
  });

  it('are many', () => {
    expect(surfaces.length).toBeGreaterThan(40);
  });

  // Place by place: drawn in one case, all of them near the time a case may take.
  it.each(places)('keep their words out of what a platform covers: %s', (place) => {
    for (const format of surfaces.filter(({ file }) => dirname(file) === place)) {
      const box = safeBox(format);
      const text = themes[format.theme ?? 'night']?.text ?? '';
      const points = pointsOfWords(DRAWINGS.get(format.draw)(format), text);
      expect(points.length, format.file).toBeGreaterThan(20);
      // An ad as thin as a line has its own margins; nothing covers it.
      const thin = format.height <= 100;
      const [x, y] = thin ? [0, 0] : [box.x, box.y];
      const [right, foot] = thin ? [format.width, format.height] : [x + box.width, y + box.height];
      for (const [px, py] of points) {
        expect(px >= x - 1 && px <= right + 1 && py >= y - 1 && py <= foot + 1, format.file).toBe(
          true,
        );
      }
    }
  });

  it('show in the guide only files of the kit, and ask nothing from outside', () => {
    const html: string = DRAWINGS.get('guide')({});
    const names = new Set(formats.map(({ file }) => file));
    const shown = [...html.matchAll(/src="([^"]+)"/g)].map(([, src]) => src ?? '');
    expect(shown.length).toBeGreaterThan(30);
    for (const src of shown) expect(names.has(src), src).toBe(true);
    expect(html).not.toMatch(/(?:src|href)="(?:https?:)?\/\/|@import|url\((?!data:)/);
  });
});
