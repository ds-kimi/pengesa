const SSH = /(?:^|[\\/])ssh(?:\.exe)?$/i;
/** A group of options whose last letter takes the next word: `-p 22`, `-tp 22`. */
const TAKES_WORD = /^-[46AaCfGgKkMNnqsTtVvXxYy]*[BbcDEeFIiJLlmOoPpQRSWw]$/;

/** Offset of the first word from `at` that is not an option of `ssh`. */
function pastOptions(words: readonly string[], at: number): number {
  let i = at;
  while (/^-./.test(words[i] ?? '')) {
    if (words[i] === '--') return i + 1;
    i += TAKES_WORD.test(words[i] as string) ? 2 : 1;
  }
  return i;
}

/**
 * The command `ssh` sends to the other machine: every word after the host,
 * joined with spaces and run by a shell there. Quotes around a word of the
 * list are gone by then.
 */
export function remoteLine(words: readonly string[]): string | undefined {
  if (!SSH.test(words[0] ?? '')) return undefined;
  const host = pastOptions(words, 1);
  const at = pastOptions(words, host + 1);
  return at < words.length ? words.slice(at).join(' ') : undefined;
}
