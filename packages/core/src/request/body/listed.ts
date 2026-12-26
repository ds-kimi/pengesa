import { ends } from './types.ts';

/**
 * A parameter with a value in quotes, which may hold what looks like another
 * one: with blanks in front of the quote, and without, where WHATWG says that
 * a blank there starts a plain value. Tried where a name starts only: from
 * each of its letters is quadratic.
 */
const QUOTED = [
  /(?<![^\s=;,"])([^\s=;,"]+)\s*=\s*"(?:\\.|[^"\\])*"/g,
  /(?<![^\s=;,"])([^\s=;,"]+)\s*="(?:\\.|[^"\\])*"/g,
];

/**
 * The values `pattern` finds of the parameter `name` in a header, the first and
 * the last ones: as parsers find them that know quotes, then as one that
 * searches the text. Without the former, texts in the quotes of another
 * parameter would push the real one out of the ends. `pattern` captures a
 * value in quotes, then one without.
 */
export function listed(header: string, name: string, pattern: RegExp): RegExpMatchArray[] {
  const without = (quoted: RegExp) =>
    header.replace(quoted, (all, key: string) => (key.toLowerCase() === name ? all : key));
  const readings = header.includes('"') ? [...QUOTED.map(without), header] : [header];
  return readings.flatMap((text) => {
    const found = [...text.matchAll(pattern)];
    return [
      ...ends(
        found.filter(([, quoted, token]) => quoted || token?.trim()),
        4,
      ),
    ];
  });
}

/**
 * True for a header with more charsets or boundaries than are read for certain.
 * No client sends one, and parsers disagree on quotes in more ways than are
 * tried here, so the body counts as one that was not read whole.
 */
export function isCrowded(contentType: string): boolean {
  return (contentType.match(/(?:charset|boundary)\s*=/gi)?.length ?? 0) > 4;
}
