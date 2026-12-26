import type { Candidate } from '../../candidates.ts';
import type { SinkMatch } from '../../match.ts';
import { lineIn } from './line.ts';
import { powershellLine } from './powershell.ts';
import { remoteLine } from './remote.ts';

/** `-5` and `-0.5` are numbers to every common tool, not options. */
const NEGATIVE_NUMBER = /^-\d+(?:\.\d+)?$/;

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
 * `env sh -c line`, `sudo`, `nice`, `docker exec ... sh -c line`. `ssh host
 * line` is one too: the other machine gives the line to a shell. Undefined
 * when no shell is given a line.
 */
export function shellStartOf(file: string, args: readonly string[]): ShellStart | undefined {
  const words = [file, ...args];
  const remote = remoteLine(words);
  // `ssh` joins all its words, so each is an argument as well.
  if (remote !== undefined) return { line: remote, before: [...args] };
  const found = lineIn(words);
  const unnamed = powershellLine(words);
  // First, or a `-c` further on in that line would be taken for its beginning.
  if (unnamed !== undefined && (!found || unnamed < found.at))
    return { line: words.slice(unnamed).join(' '), before: [...args] };
  if (!found) return undefined;
  return { line: words.slice(found.at, found.end).join(' '), before: words.slice(1, found.at) };
}

/** The command line alone, where an option says that there is one. */
export function shellLineOf(file: string, args: readonly string[]): string | undefined {
  const words = [file, ...args];
  const found = lineIn(words);
  return remoteLine(words) ?? (found && words.slice(found.at, found.end).join(' '));
}

/**
 * Words compared for all values of a call. Only values repeated almost whole,
 * thousands of words long, or thousands of them need more: one is then taken
 * for the arguments it resembles.
 */
const MAX_COMPARED = 4_000_000;

/**
 * True when `args` holds every word of `text` in a row, one of them among
 * `options`: the application split a request value on spaces and handed
 * the pieces to the program (`spawn('convert', value.split(' '))`). All the
 * words have to be there, so text that merely mentions an option the
 * developer also uses is not taken for it.
 */
function isSplitInto(
  text: string,
  args: readonly string[],
  options: ReadonlySet<string>,
  spent: { compared: number },
): boolean {
  if (!/\s/.test(text) || !text.includes('-')) return false;
  const words = text.trim().split(/\s+/);
  if (words.length > args.length || !words.some((word) => options.has(word))) return false;
  for (let at = 0; at <= args.length - words.length; at++) {
    let same = 0;
    while (same < words.length && args[at + same] === words[same]) same++;
    spent.compared += same + 1;
    if (same === words.length || spent.compared > MAX_COMPARED) return true;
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
  // Two spaces in a row leave an empty argument between the words.
  const sent = args.filter(Boolean);
  const spent = { compared: 0 };
  const candidate = candidates.find(
    ({ text }) => wanted.has(text) || isSplitInto(text, sent, wanted, spent),
  );
  return candidate && { reason: 'value is read as an option by the program', candidate };
}
