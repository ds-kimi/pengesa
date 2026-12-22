/** Where a command writes. Tests pass their own. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Asks a yes or no question. Missing when nobody is there to answer. */
  ask?(question: string): Promise<boolean>;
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
