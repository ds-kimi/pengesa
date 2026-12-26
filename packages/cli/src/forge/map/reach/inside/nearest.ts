import type { Span } from '../../read/expression.ts';

/** Finds, among many pieces of code, the smallest one around a token. */
export type Nearest<T> = (at: number) => T | undefined;

/** For each span, the one before it that ends later: -1 for none. */
function outerOf(spans: readonly Span[]): Int32Array {
  const outer = new Int32Array(spans.length).fill(-1);
  for (let i = 1; i < spans.length; i++) {
    let j = i - 1;
    while (j >= 0 && (spans[j] as Span).to <= (spans[i] as Span).to) j = outer[j] as number;
    outer[i] = j;
  }
  return outer;
}

/**
 * Sorts `items` once, so that a question for every name of a file does not go
 * through all of them each time. Of two with one span the first is kept.
 */
export function nearest<T>(items: readonly T[], spanOf: (item: T) => Span): Nearest<T> {
  const all = items.map((item) => ({ item, from: spanOf(item).from, to: spanOf(item).to }));
  const list = all
    .sort((a, b) => a.from - b.from || b.to - a.to)
    .filter(({ from, to }, i) => all[i - 1]?.from !== from || all[i - 1]?.to !== to);
  const outer = outerOf(list);
  return (at) => {
    let low = 0;
    let high = list.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((list[middle] as Span).from <= at) low = middle + 1;
      else high = middle;
    }
    let i = low - 1;
    while (i >= 0 && (list[i] as Span).to < at) i = outer[i] as number;
    return list[i]?.item;
  };
}

/** What `make` gives for `key`, made once. */
export function once<K extends object, T>(kept: WeakMap<K, T>, key: K, make: () => T): T {
  const found = kept.get(key) ?? make();
  kept.set(key, found);
  return found;
}
