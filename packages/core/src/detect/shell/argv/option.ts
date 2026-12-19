import type { Candidate } from '../../candidates.ts';
import type { SinkMatch } from '../../match.ts';

/** `-5` and `-0.5` are numbers to every common tool, not options. */
const NEGATIVE_NUMBER = /^-\d+(?:\.\d+)?$/;

/** Programs that run their argument as a command line when given `-c` or `/c`. */
const SHELLS =
  /(?:^|[\\/])(?:sh|bash|dash|zsh|ksh|ash|busybox|cmd(?:\.exe)?|powershell(?:\.exe)?|pwsh)$/i;
const RUN_FLAG = /^(?:-[a-z]*c|\/c|-command)$/i;

/**
 * The command line inside an argument list that starts a shell by hand
 * (`spawn('sh', ['-c', line])`), which needs the shell check and not this
 * one. The shell may itself be an argument of the program that is started:
 * `env sh -c line`, `sudo`, `nice`, `docker exec ... sh -c line`. Undefined
 * when no shell is given a line.
 */
export function shellLineOf(file: string, args: readonly string[]): string | undefined {
  const words = [file, ...args];
  const shell = words.findIndex((word) => SHELLS.test(word));
  if (shell < 0) return undefined;
  const flag = words.findIndex((word, i) => i > shell && RUN_FLAG.test(word));
  return flag >= 0 ? words[flag + 1] : undefined;
}

/** A value is split into at most this many arguments before it is given up on. */
const MAX_WORDS = 64;

/**
 * True when `args` holds every word of `text` in a row, one of them among
 * `options`: the application split a request value on spaces and handed
 * the pieces to the program (`spawn('convert', value.split(' '))`). All the
 * words have to be there, so text that merely mentions an option the
 * developer also uses is not taken for it.
 */
function isSplitInto(text: string, args: readonly string[], options: ReadonlySet<string>): boolean {
  if (!/\s/.test(text) || !text.includes('-')) return false;
  const words = text.trim().split(/\s+/, MAX_WORDS + 1);
  if (words.length > MAX_WORDS || !words.some((word) => options.has(word))) return false;
  for (
    let at = args.indexOf(words[0] as string);
    at >= 0;
    at = args.indexOf(words[0] as string, at + 1)
  ) {
    if (words.every((word, i) => args[at + i] === word)) return true;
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
 */
export function detectArgumentInjection(
  args: readonly string[],
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const end = args.indexOf('--');
  const options = (end < 0 ? args : args.slice(0, end)).filter(
    (arg) => arg.length > 1 && arg.startsWith('-') && !NEGATIVE_NUMBER.test(arg),
  );
  if (!options.length) return undefined;
  const wanted = new Set(options);
  const candidate = candidates.find((c) => wanted.has(c.text) || isSplitInto(c.text, args, wanted));
  return candidate && { reason: 'value is read as an option by the program', candidate };
}
