/** Where a command writes. Tests pass their own. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Asks a yes or no question. Missing when nobody is there to answer. */
  ask?(question: string): Promise<boolean>;
}

// Model output, and the names and texts of a repository, reach a terminal.
// Escape sequences in them could rewrite the screen or the title bar, so every
// control character but newline and tab is removed.
export function terminalSafe(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
}

export type Level = 'ok' | 'note' | 'warn';

/** One finding of `doctor`, or one line of a summary. */
export interface Line {
  level: Level;
  text: string;
}

const MARKS: Record<Level, string> = { ok: 'ok  ', note: 'note', warn: 'WARN' };

/** Lines under a heading, each marked so a warning stands out without colour. */
export function section(title: string, lines: readonly Line[]): string {
  const body = lines.map(
    (line) => `  ${MARKS[line.level]}  ${line.text.replace(/\n/g, '\n        ')}`,
  );
  return `${title}\n${body.join('\n')}\n`;
}
