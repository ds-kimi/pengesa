import { cell } from '../map/output/markdown.ts';

/** A Markdown table. A name in a cell cannot leave it. */
export function table(
  head: readonly string[],
  rows: ReadonlyArray<readonly (string | number)[]>,
): string {
  const line = (cells: readonly (string | number)[]) =>
    `| ${cells.map((one) => cell(String(one))).join(' | ')} |`;
  return [line(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n');
}
