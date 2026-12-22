// Words of a question that say nothing about its subject.
const EMPTY = new Set(
  'a an and are as at be been by can do does for from get has have how i if in into is it its me my of on or should so that the their then there this to use was what when where which who why will with without you your'.split(
    ' ',
  ),
);

// What people ask, and the word of the documentation for it.
const SAME: Record<string, string> = {
  slow: 'cost ms',
  speed: 'cost ms',
  performance: 'cost ms',
};

/** Enough to match "blocked" with "block" and "queries" with "query". Not a real stemmer. */
export function stem(word: string): string {
  if (word.length < 4) return word;
  return word
    .replace(/ies$/, 'y')
    .replace(/(?<=[^s])s$/, '')
    .replace(/(?<=\w{3})(?:ing|ed)$/, '')
    .replace(/(?<=\w{3})e$/, '');
}

/** An id such as `sqli.sink` counts whole, and in pieces. */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+(?:[._'-][\p{L}\p{N}]+)*/gu) ?? []).flatMap(
    (word) => {
      const parts = word.split(/[._'-]/);
      return parts.length > 1 ? [word, ...parts.map(stem)] : [stem(word)];
    },
  );
}

export function questionWords(text: string): string[] {
  const kept = text.split(/\s+/).filter((word) => !EMPTY.has(word.toLowerCase()));
  return [...new Set(wordsOf(kept.map((word) => SAME[word.toLowerCase()] ?? word).join(' ')))];
}
