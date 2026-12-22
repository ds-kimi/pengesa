import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Post, postsFolder } from '../post/types.ts';

export interface ChartData {
  title: string;
  /** What the numbers count, as the head of their column: "Cases", "Time (ms)". */
  counts: string;
  source: { name: string; url: string };
  rows: { name: string; value: number }[];
}

const isText = (value: unknown) => typeof value === 'string' && value !== '';

function readProblem(data: Partial<ChartData>): string | undefined {
  if (!isText(data.title) || !isText(data.counts)) return 'needs a title, and counts';
  const { name, url } = data.source ?? {};
  if (!isText(name) || !/^(?:https:\/\/|\/(?!\/))/.test(url ?? '')) {
    return 'needs its source: { "name", "url" }';
  }
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const good = rows.every(
    (row) => isText(row?.name) && Number.isFinite(row.value) && row.value >= 0,
  );
  return good && rows.length ? undefined : 'needs rows of { "name", "value" }, from 0 up';
}

/** The numbers of a chart, from a file of the folder of its post. Throws what is wrong. */
export function readChart(folder: string, file: string): ChartData {
  if (!/^\.\/[\w-]+\.json$/.test(file)) throw new Error(`${file} has to be ./name.json`);
  const data = JSON.parse(readFileSync(join(folder, file), 'utf8'));
  const problem = readProblem(data ?? {});
  if (problem) throw new Error(`${file} ${problem}`);
  return data;
}

export const chartOf = ({ slug }: Pick<Post, 'slug'>, file: string): ChartData =>
  readChart(join(process.cwd(), postsFolder, slug), file);
