import { cell } from '../map/output/markdown.ts';

/** Text of the app as Markdown shows it: no tag, link or picture comes out of a name. */
export const plain = (text: string): string =>
  // The backslashes first: one of the name would undo the one put before a `<`.
  cell(text.replaceAll('\\', '\\\\')).replace(/[<[\]]/g, '\\$&');

/** A Markdown table. A name in a cell cannot leave it. */
export function table(
  head: readonly string[],
  rows: ReadonlyArray<readonly (string | number)[]>,
): string {
  const line = (cells: readonly (string | number)[]) =>
    `| ${cells.map((one) => plain(String(one))).join(' | ')} |`;
  return [line(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n');
}
