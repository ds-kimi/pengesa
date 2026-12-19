// Event values are attack payloads. In Markdown they could close a code span,
// break a table or inject HTML into whatever renders the report, so every
// value goes through `code()`, which neutralises all three.

/** A value as an inline code span that no payload can escape. */
export function code(text: string): string {
  const flat = text
    .replace(/[\r\n]+/g, ' ')
    .replace(/`/g, 'ʼ')
    .replace(/\|/g, '\\|');
  return flat ? `\`${flat}\`` : '';
}

/** A Markdown table; cells are written as given, so escape them first. */
export function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}
