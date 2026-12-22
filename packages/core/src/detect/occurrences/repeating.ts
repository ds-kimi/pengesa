/** For each length of `text`, how much of its start its end repeats. */
function repeatsOf(text: string): Int32Array {
  const repeats = new Int32Array(text.length);
  for (let i = 1, same = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    while (same && code !== text.charCodeAt(same)) same = repeats[same - 1] as number;
    if (code === text.charCodeAt(same)) same++;
    repeats[i] = same;
  }
  return repeats;
}

/**
 * Calls `found` with each place of `text` in `haystack` from `from` on, until
 * it returns false (Knuth, Morris and Pratt). Each character is read once
 * whatever the text is, where `indexOf` compares the whole text again at
 * every place: with 50 kB that occur 50,000 times, that held a server for
 * seconds.
 */
export function eachOffset(
  haystack: string,
  text: string,
  from: number,
  found: (offset: number) => boolean,
): void {
  const repeats = repeatsOf(text);
  for (let i = from, same = 0; i < haystack.length; i++) {
    const code = haystack.charCodeAt(i);
    while (same && code !== text.charCodeAt(same)) same = repeats[same - 1] as number;
    if (code === text.charCodeAt(same)) same++;
    if (same < text.length) continue;
    if (!found(i - text.length + 1)) return;
    same = repeats[same - 1] as number;
  }
}
