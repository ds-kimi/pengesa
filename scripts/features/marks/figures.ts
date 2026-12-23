import type { Read } from '../list.ts';

const BENCHMARKS = 'docs/benchmarks.md';
const FORGED = 'docs/forge-results.md';
const BYPASSES = 'docs/bypass-log.md';

interface Source {
  file: string;
  /** The first group is the figure. */
  at: RegExp;
  /** When the figure is on several lines: all of them, or the one that is kept. */
  of?: 'sum' | 'min' | 'max';
}

// Only the table compared with a run without pengesa, whose rows end in two counts of 0: another has the same names.
const APPS =
  /^\| (?:hackathon-starter|Umami|Payload) [^|]*\|[^|]*\| (\d+) \|[^|]*\| \*\*0\*\* \| 0 \|$/gm;
const EDGE = /^\| `pengesa\/\w+`[^|]*\| [\d.]+ kB \| ([\d.]+) kB \|$/gm;
const ROUND_5 = 'The record is `corpus/product/round-5.json`';
const attempts = (group: string) =>
  new RegExp(`${group}(?=[^\\n]*${ROUND_5.replace(/[./]/g, '\\$&')})`);

/** Where each figure is measured. It is read from there, and never typed a second time. */
export const FIGURES: Readonly<Record<string, Source>> = {
  'sql.postgres': { file: BENCHMARKS, at: /^\| Cases \| ([\d,]+) \|/m },
  'sql.mysql': { file: BENCHMARKS, at: /^\| Cases \| [\d,]+ \| ([\d,]+) \|/m },
  'sql.sqlite': { file: BENCHMARKS, at: /^\| Cases \|(?: [\d,]+ \|){2} ([\d,]+) \|$/m },
  'apps.requests': { file: BENCHMARKS, at: APPS, of: 'sum' },
  'cost.request': {
    file: BENCHMARKS,
    at: /^\| GET with a query, a cookie and a referer \| ([\d.]+) ms/m,
  },
  'cost.prepare': { file: BENCHMARKS, at: /^\| `better-sqlite3` `prepare`.*\| ([\d.]+) ms \|$/m },
  'cost.start': { file: BENCHMARKS, at: /^\| Node: import `pengesa\/node`.*\| (\d+) ms \|$/m },
  'edge.smallest': { file: BENCHMARKS, at: EDGE, of: 'min' },
  'edge.largest': { file: BENCHMARKS, at: EDGE, of: 'max' },
  'bypass.attempts': { file: BYPASSES, at: attempts('(\\d+) attempts') },
  'bypass.caught': { file: BYPASSES, at: attempts('(\\d+) were caught') },
  'bypass.fixed': { file: BYPASSES, at: attempts('(\\d+) got through and were fixed') },
  'bypass.open': { file: BYPASSES, at: attempts('(\\d+) are limits') },
  'shop.holes': { file: FORGED, at: /^\| Holes in the key \| \d+ \| (\d+) \|/m },
  'shop.named': { file: FORGED, at: /^\| Named in the report.*?\| \d+ \| (\d+) \|/m },
  'shop.builtin': { file: FORGED, at: /^\| Stopped by the built-in rules \| \d+ \| (\d+) \|/m },
  'shop.stopped': {
    file: FORGED,
    at: /^\| \*\*Stopped with the forged.*?\| \*\*\d+\*\* \| \*\*(\d+)\*\* \|/m,
  },
  'clinic.holes': { file: FORGED, at: /^\| Holes in the key(?: \| \d+){2} \| (\d+) \|/m },
  'clinic.named': {
    file: FORGED,
    at: /^\| Named in the report of the agents(?: \| \d+){2} \| (\d+) \|/m,
  },
  'clinic.builtin': {
    file: FORGED,
    at: /^\| Stopped by the built-in rules(?: \| \d+){2} \| (\d+) \|/m,
  },
  'clinic.stopped': {
    file: FORGED,
    at: /^\| \*\*Stopped with the forged detectors\*\*(?: \| \*\*\d+\*\*){2} \| \*\*(\d+)\*\*/m,
  },
  'shop.visits': {
    file: FORGED,
    at: /^\| Normal use refused \|.*?visits \| 0 of (\d+) visits \|/m,
  },
  'clinic.visits': {
    file: FORGED,
    at: /^\| Normal use refused(?: \| 0 of \d+ visits){2} \| 0 of (\d+) visits/m,
  },
  'umami.requests': { file: FORGED, at: /^\| Normal use refused .*\| 0 of (\d+) requests \|$/m },
};

/** A figure as the file that measures it has it. Throws when it is not there any more. */
export function figure(name: string, read: Read): string {
  const source = FIGURES[name];
  if (!source) throw new Error(`there is no figure ${name} in scripts/features/marks/figures.ts`);
  const { file, at, of } = source;
  const text = read(file);
  const found = of ? [...text.matchAll(at)].map((m) => m[1] ?? '') : [at.exec(text)?.[1] ?? ''];
  if (!found.length || found.includes('')) {
    throw new Error(`${file} has no ${name}: correct scripts/features/marks/figures.ts`);
  }
  if (of === 'sum') return found.reduce((sum, one) => sum + Number(one), 0).toLocaleString('en');
  const sorted = found.toSorted((a, b) => Number(a) - Number(b));
  return (of === 'max' ? sorted.at(-1) : sorted[0]) as string;
}
