import { wordsOf } from './words.ts';

const LENGTH = 22;

/** The part of the text with the most of the words, cut where the asked words are. */
export function extract(text: string, asked: string[]): string[] {
  const words = text.split(' ');
  const hits = words.map((word) => wordsOf(word).some((part) => matches(part, asked)));
  let best = 0;
  let most = -1;
  for (let start = 0; start === 0 || start + LENGTH <= words.length; start++) {
    const total = hits.slice(start, start + LENGTH).filter(Boolean).length;
    if (total > most) [best, most] = [start, total];
  }
  const pieces = [best > 0 ? '… ' : ''];
  for (let at = best; at < Math.min(best + LENGTH, words.length); at++) {
    // Pieces alternate: plain, asked, plain.
    if (hits[at]) pieces.push(words[at] ?? '', ' ');
    else pieces[pieces.length - 1] += `${words[at]} `;
  }
  if (best + LENGTH < words.length) pieces[pieces.length - 1] += '…';
  return pieces;
}

function matches(word: string, asked: string[]): boolean {
  const last = asked.at(-1) ?? '';
  return asked.includes(word) || (last.length > 1 && word.startsWith(last));
}
