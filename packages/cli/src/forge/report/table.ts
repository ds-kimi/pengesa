import { cell } from '../map/output/markdown.ts';

/**
 * What Markdown would read in a name: a tag, a link or a picture, emphasis
 * (`GET /a/*, GET /b/*` loses both stars), `&lt;`, and the addresses GitHub
 * makes a link of. A `_` between letters is one, and stays readable.
 */
const MARKS = /[<[\]*~]|(?<![^\W_])_|_(?![^\W_])|&(?=#?\w+;)|:(?=\/\/)|(?<=(?<!\w)www)\./gi;

/** Text of the app as Markdown shows it: a name stays what it is. */
export const plain = (text: string): string =>
  // The backslashes first: one of the name would undo the one put before a `<`.
  cell(text.replaceAll('\\', '\\\\')).replace(MARKS, '\\$&');

/** A Markdown table. A name in a cell cannot leave it. */
export function table(
  head: readonly string[],
  rows: ReadonlyArray<readonly (string | number)[]>,
): string {
  const line = (cells: readonly (string | number)[]) =>
    `| ${cells.map((one) => plain(String(one))).join(' | ')} |`;
  return [line(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n');
}
