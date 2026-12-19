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
 * one. Undefined for any other program.
 */
export function shellLineOf(file: string, args: readonly string[]): string | undefined {
  if (!SHELLS.test(file)) return undefined;
  const flag = args.findIndex((arg) => RUN_FLAG.test(arg));
  return flag >= 0 ? args[flag + 1] : undefined;
}

/**
 * Looks for a request value that is a whole argument of a program started
 * without a shell and that the program will read as an option: it starts
 * with `-` and no `--` comes before it. No shell is involved, so quoting is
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
  const candidate = candidates.find((c) => wanted.has(c.text));
  return candidate && { reason: 'value is read as an option by the program', candidate };
}
