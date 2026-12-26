import { isShell, shellLineOf } from '../detect/shell/index.ts';
import { commandsIn } from './read.ts';
import type { Word } from './words.ts';

/** `cmd /c cmd /c ...` nests without end; past this a line is not followed. */
const MAX_DEPTH = 8;

const OTHER_SYNTAX = /(?:^|[\\/])(?:fish|t?csh|cmd|powershell|pwsh)(?:\.exe)?$/i;
/** Signs that these shells read in another way than `sh`: what is quoted for one is not for the other. */
const READ_OTHERWISE = /['^%\\`!#\u2018-\u201e]/;
const CMD = /(?:^|[\\/])cmd(?:\.exe)?$/i;

const ASSIGNMENT = /^\w+\+?=/;

/** The programs of one command of a line, or undefined when it cannot be told. */
function programsOfWords(words: readonly Word[], depth: number): string[] | undefined {
  const [first, ...rest] = words;
  // `PATH=/tmp ffmpeg` starts another `ffmpeg`.
  if (!first?.plain || ASSIGNMENT.test(first.text)) return undefined;
  if (isShell(first.text) && !rest.every((word) => word.plain)) return undefined;
  return follow(
    first.text,
    rest.map((word) => word.text),
    depth,
  );
}

function read(line: string, shell: string, depth: number): string[] | undefined {
  if (depth > MAX_DEPTH) return undefined;
  if (OTHER_SYNTAX.test(shell) && READ_OTHERWISE.test(line)) return undefined;
  const programs = new Set<string>();
  for (const words of commandsIn(line) ?? []) {
    const found = programsOfWords(words, depth);
    if (!found) return undefined;
    for (const program of found) programs.add(program);
  }
  // A line without a program still started its shell.
  return programs.size ? [...programs] : undefined;
}

function follow(file: string, args: readonly string[], depth: number): string[] | undefined {
  const line = isShell(file) ? shellLineOf(file, args) : undefined;
  if (line === undefined) return [file];
  // Node writes the `"` of an argument as `\"`, which ends the quotes for `cmd`:
  // `calc` runs in `['/c', 'ffmpeg', 'a" & calc "b']`.
  if (CMD.test(file) && line.includes('"')) return undefined;
  const inside = read(line, file, depth + 1);
  return inside && [...new Set([file, ...inside])];
}

/**
 * The programs that a line given to `shell` starts, the shell left out.
 * Undefined when the line cannot be read whole: it may start others.
 */
export function programsIn(line: string, shell: string): string[] | undefined {
  return read(line, shell, 0);
}

/**
 * The programs started by `file` with its arguments: itself, and those of the
 * line when it is a shell that is given one.
 */
export function programsOf(file: string, args: readonly string[]): string[] | undefined {
  return follow(file, args, 0);
}
