/** Gives the words of a file, so that a change of anything else is not a change. */
export type Words = (source: string) => string;

export const sameSpaces: Words = (source) => source.replace(/\s+/g, ' ').trim();

/** Of a component: imports, classes, punctuation and line breaks are not what the page says. */
export const wordsOfCode: Words = (source) =>
  source
    .replace(/^import [\s\S]*?;$/gm, '')
    .replace(/^\s*(?:\/\*[\s\S]*?\*\/|\/\/.*)$/gm, '')
    .replace(/ className=(?:"[^"]*"|\{[^}]*\})/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
