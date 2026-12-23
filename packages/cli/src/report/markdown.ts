import { terminalSafe } from '../output.ts';

// Event values are attack payloads. In Markdown they could close a code span,
// break a table or inject HTML into whatever renders the report, so every
// value goes through `code()`, which neutralises all three.

/** A value as an inline code span that no payload can escape. */
export function code(text: string): string {
  // First of all: a control character removed later could join a backslash and a bar.
  const flat = terminalSafe(text.replace(/[\r\n]+/g, ' '))
    .replace(/`/g, 'ʼ')
    // `\\|` is a backslash and the end of the cell for some renderers: the rest
    // of the value would then stand outside the code span.
    .replace(/\\\|/g, '\\ |')
    .replace(/\|/g, '\\|');
  return flat ? `\`${flat}\`` : '';
}

/** A Markdown table; cells are written as given, so escape them first. */
export function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

/** An HTTP method as it is, or as a value: a fetch server takes any word, with a bar in it too. */
export function word(text: string): string {
  return /^[A-Z]+$/.test(text) ? text : code(text);
}
