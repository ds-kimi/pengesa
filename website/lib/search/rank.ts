import { extract } from './extract.ts';
import type { Entry, Hit } from './types.ts';
import { questionWords, wordsOf } from './words.ts';

interface Counted {
  counts: Map<string, number>;
  length: number;
}

const WEIGHTS = { page: 4, heading: 6, text: 1 } as const;

function count(entry: Entry): Counted {
  const counts = new Map<string, number>();
  for (const [field, weight] of Object.entries(WEIGHTS) as [keyof typeof WEIGHTS, number][]) {
    for (const word of wordsOf(entry[field])) counts.set(word, (counts.get(word) ?? 0) + weight);
  }
  return { counts, length: wordsOf(entry.text).length + 20 };
}

/** The last word may be half typed, so the start of a longer one counts too, for less. */
function found(counts: Map<string, number>, word: string, open: boolean): number {
  const exact = counts.get(word) ?? 0;
  if (exact || !open || word.length < 2) return exact;
  for (const [known, times] of counts) if (known.startsWith(word)) return times / 2;
  return 0;
}

/** BM25, the usual formula: rare words weigh more, and long texts do not win by length. */
function score(all: Counted[], words: string[], average: number): number[] {
  const scores = all.map(() => 0);
  for (const [at, word] of words.entries()) {
    const times = all.map(({ counts }) => found(counts, word, at === words.length - 1));
    const having = times.filter(Boolean).length;
    const rare = Math.log(1 + (all.length - having + 0.5) / (having + 0.5));
    for (const [i, n] of times.entries()) {
      const long = 0.4 + (0.6 * (all[i]?.length ?? average)) / average;
      scores[i] = (scores[i] ?? 0) + (rare * n * 2.2) / (n + 1.2 * long);
    }
  }
  return scores;
}

export function searcher(entries: Entry[]): (question: string, limit?: number) => Hit[] {
  const all = entries.map(count);
  const average = all.reduce((sum, { length }) => sum + length, 0) / (all.length || 1);
  return (question, limit = 8) => {
    const words = questionWords(question);
    const scores = score(all, words, average);
    return entries
      .map((entry, i) => ({ entry, score: scores[i] ?? 0 }))
      .filter((hit) => hit.score > 0)
      .toSorted((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ entry }) => ({ entry, extract: extract(entry.text, words) }));
  };
}
