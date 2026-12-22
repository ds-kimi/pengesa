import type { ShellToken } from '../reader.ts';

/** A stretch of the command, `end` exclusive. */
export interface Region {
  start: number;
  end: number;
}

/** The two ways to write `'` in a single-quoted word: shell-escape's and Python's. */
const APOSTROPHES = ["'\\''", `'"'"'`];

/** Offsets of the quotes that open a single-quoted string. */
function openings(command: string, tokens: readonly ShellToken[]): Set<number> {
  const quotes = tokens.filter((t) => t.kind === 'syntax' && command.slice(t.start, t.end) === "'");
  // Nothing nests inside single quotes, so they open and close in turn.
  return new Set(quotes.filter((_, i) => i % 2 === 0).map((t) => t.start));
}

/**
 * Where the command holds the whole of `text` as one correctly quoted word.
 * Quoting `'tis` gives `''\''tis'`, in which `'tis` can be read again right
 * after the escape: the application's own quote, not the client's. In order.
 */
export function quotedRegions(
  command: string,
  tokens: readonly ShellToken[],
  text: string,
): Region[] {
  if (!text.includes("'")) return [];
  const regions: Region[] = [];
  let opening: Set<number> | undefined;
  for (const apostrophe of APOSTROPHES) {
    const word = `'${text.replaceAll("'", apostrophe)}'`;
    for (let at = command.indexOf(word); at >= 0; at = command.indexOf(word, at + word.length)) {
      opening ??= openings(command, tokens);
      if (opening.has(at)) regions.push({ start: at, end: at + word.length });
    }
  }
  return regions.sort((a, b) => a.start - b.start);
}
