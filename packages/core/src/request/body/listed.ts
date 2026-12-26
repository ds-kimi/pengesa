import { ends } from './types.ts';

/**
 * A parameter with a value in quotes, which may hold what looks like another
 * one. Tried where a name starts only: from each of its letters is quadratic.
 */
const QUOTED = /(?<![^\s=;,"])([^\s=;,"]+)\s*=\s*"(?:\\.|[^"\\])*"/g;

/**
 * What `pattern` finds of the parameter `name` in a header, the first and the
 * last ones: as a parser finds them that knows quotes, then as one that
 * searches the text. Without the first, texts in the quotes of another
 * parameter would push the real one out of the ends.
 */
export function listed(header: string, name: string, pattern: RegExp): RegExpMatchArray[] {
  const plain = header.replace(QUOTED, (all, key: string) =>
    key.toLowerCase() === name ? all : key,
  );
  return [plain, header].flatMap((text) => [...ends([...text.matchAll(pattern)], 4)]);
}
