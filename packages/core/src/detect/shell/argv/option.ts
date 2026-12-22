import type { Candidate } from '../../candidates.ts';
import type { SinkMatch } from '../../match.ts';

/** `-5` and `-0.5` are numbers to every common tool, not options. */
const NEGATIVE_NUMBER = /^-\d+(?:\.\d+)?$/;

/** Programs that run their argument as a command line when given `-c` or `/c`. */
const SHELLS =
  /(?:^|[\\/])(?:sh|bash|dash|zsh|ksh|ash|fish|busybox|cmd(?:\.exe)?|powershell(?:\.exe)?|pwsh)$/i;
const RUN_FLAG = /^(?:-[a-z]*c|\/[ckr]|-command)$/i;
/** These run everything after the flag as one line, not only the next argument. */
const JOINS_REST = /(?:^|[\\/])(?:cmd|powershell|pwsh)(?:\.exe)?$/i;

/** A shell started through an argument list. */
export interface ShellStart {
  /** The command line it is given. */
  line: string;
  /**
   * The arguments up to that line. They are still checked as arguments: a
   * request that supplies several can write `sh` and `-c` among them, and
   * the program may be `tar`.
   */
  before: string[];
}

/**
 * The command line inside an argument list that starts a shell by hand
 * (`spawn('sh', ['-c', line])`), which needs the shell check and not this
 * one. The shell may itself be an argument of the program that is started:
 * `env sh -c line`, `sudo`, `nice`, `docker exec ... sh -c line`. Undefined
 * when no shell is given a line.
 */
export function shellStartOf(file: string, args: readonly string[]): ShellStart | undefined {
  const words = [file, ...args];
  const shell = words.findIndex((word) => SHELLS.test(word));
  if (shell < 0) return undefined;
  const flag = words.findIndex((word, i) => i > shell && RUN_FLAG.test(word));
  if (flag < 0 || flag + 1 >= words.length) return undefined;
  const end = JOINS_REST.test(words[shell] as string) ? words.length : flag + 2;
  return { line: words.slice(flag + 1, end).join(' '), before: words.slice(1, flag + 1) };
}

/** The command line alone. */
export function shellLineOf(file: string, args: readonly string[]): string | undefined {
  return shellStartOf(file, args)?.line;
}

/**
 * Words compared for one value. Only a value repeated almost whole, thousands
 * of words long, needs more: it is then taken for the arguments it resembles.
 */
const MAX_COMPARED = 1_000_000;

/**
 * True when `args` holds every word of `text` in a row, one of them among
 * `options`: the application split a request value on spaces and handed
 * the pieces to the program (`spawn('convert', value.split(' '))`). All the
 * words have to be there, so text that merely mentions an option the
 * developer also uses is not taken for it.
 */
function isSplitInto(text: string, sent: readonly string[], options: ReadonlySet<string>): boolean {
  if (!/\s/.test(text) || !text.includes('-')) return false;
  const words = text.trim().split(/\s+/);
  // Two spaces in a row leave an empty argument between the words.
  const args = sent.filter(Boolean);
  if (words.length > args.length || !words.some((word) => options.has(word))) return false;
  let compared = 0;
  for (let at = 0; at <= args.length - words.length; at++) {
    let same = 0;
    while (same < words.length && args[at + same] === words[same]) same++;
    compared += same;
    if (same === words.length || compared > MAX_COMPARED) return true;
  }
  return false;
}

/**
 * Looks for a request value that is a whole argument of a program started
 * without a shell, or several of them in a row, and that the program will
 * read as an option: it starts with `-` and no `--` comes before it. No shell is involved, so quoting is
 * not the question; `git clone <value>` with `--upload-pack=...` as the
 * value runs a command all the same.
 *
 * An option the application built itself (`--depth=` followed by the value)
 * is a different argument from the value and is left alone.
 *
 * A `--` the request itself sent ends nothing: after `-o` it is a file name,
 * and the next value is an option again.
 */
export function detectArgumentInjection(
  args: readonly string[],
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const end = candidates.some((c) => c.text === '--') ? -1 : args.indexOf('--');
  const options = (end < 0 ? args : args.slice(0, end)).filter(
    (arg) => arg.length > 1 && arg.startsWith('-') && !NEGATIVE_NUMBER.test(arg),
  );
  if (!options.length) return undefined;
  const wanted = new Set(options);
  const candidate = candidates.find((c) => wanted.has(c.text) || isSplitInto(c.text, args, wanted));
  return candidate && { reason: 'value is read as an option by the program', candidate };
}
