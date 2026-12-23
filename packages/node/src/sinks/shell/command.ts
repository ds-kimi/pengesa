import { shellStartOf } from '@pengesa/core';

/**
 * What a `child_process` call will run: a line for a shell, or a program's
 * arguments. `before` holds the arguments in front of the line of a shell
 * started by hand. `file` is the program named in the call, when it is not `exec`.
 */
export type Started = ({ line: string; before?: string[] } | { args: string[] }) & {
  file?: string;
};

/** `exec(command)` and `execSync(command)`: always a shell. */
export function readExec(args: unknown[]): Started | undefined {
  return typeof args[0] === 'string' ? { line: args[0] } : undefined;
}

/** An argument as text. Node starts the program with an empty one for an object that has no text. */
function textOf(argument: unknown): string {
  try {
    return String(argument);
  } catch {
    return '';
  }
}

/** The arguments and the options of `(file, args?, options?)`. */
export function argumentsOf(args: unknown[]): {
  list: string[];
  options: { shell?: unknown; execPath?: unknown };
} {
  const list = Array.isArray(args[1]) ? args[1].map(textOf) : [];
  // Node takes the options from the third place when the second is a list
  // or is left out as `null`: `spawn(line, null, { shell: true })`.
  const second = Array.isArray(args[1]) || args[1] == null ? args[2] : args[1];
  return { list, options: typeof second === 'object' && second !== null ? second : {} };
}

/**
 * `spawn(file, args?, options?)` and the `execFile` family. With the
 * `shell` option Node joins the file and its arguments with spaces and
 * hands the line to a shell, so that line is what gets checked. A shell
 * started by hand (`sh -c line`) is read the same way.
 */
export function readSpawn(args: unknown[]): Started | undefined {
  const file = args[0];
  if (typeof file !== 'string') return undefined;
  const { list, options } = argumentsOf(args);
  if (options.shell) return { line: [file, ...list].join(' ') };
  return shellStartOf(file, list) ?? { args: list, file };
}
