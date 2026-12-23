/** Programs that run their argument as a command line when given `-c` or `/c`. */
const SHELLS =
  /(?:^|[\\/])(?:(?:ba|da|z|k|mk|a|fi|c|tc|rba)?sh|busybox|su|runuser|cmd|powershell|pwsh)(?:\.exe)?$/i;
const RUN_FLAG = /^(?:-[a-z]*c|\/[ckr]|-com(?:m(?:a(?:nd?)?)?)?|--command)$/i;
/** These run everything after the flag as one line, not only the next argument. */
const JOINS_REST = /(?:^|[\\/])(?:cmd|powershell|pwsh)(?:\.exe)?$/i;
/** Long options of `bash`, which takes them with one dash as well. The first two take the next word. */
const LONG = /^--?(?:(rcfile|init-file)|login|norc|noprofile|noediting|posix|restricted|verbose)$/;

/** True for a program that can be given a command line to run. */
export function isShell(program: string): boolean {
  return SHELLS.test(program);
}

/** How many words after the option `word` are its own: `-ceuo pipefail`, `-oec pipefail`, `--rcfile x`. */
function takes(word: string): number {
  const long = LONG.exec(word);
  if (long) return long[1] ? 1 : 0;
  return /^[-+][A-Za-z]+$/.test(word) ? word.replace(/[^oO]/g, '').length : 0;
}

/** Where a command line stands among the words, `end` exclusive. */
interface Line {
  at: number;
  end: number;
}

/**
 * The line of a POSIX shell, from its own options: `c` may stand anywhere
 * in a group (`-ceu`), and the line is the first word after all of them.
 */
function afterOptions(words: readonly string[], shell: number): Line | undefined {
  let at = shell + 1;
  let runs = false;
  for (; /^(?:[-+].|-$)/s.test(words[at] ?? ''); at++) {
    const word = words[at] as string;
    // A dash alone ends the options as two do.
    if (word === '--' || word === '-') {
      at++;
      break;
    }
    if (/^-[A-Za-z]*c/.test(word) && !LONG.test(word)) runs = true;
    at += takes(word);
  }
  return runs && at < words.length ? { at, end: at + 1 } : undefined;
}

/** The line that a shell among the words is given, if any. */
export function lineIn(words: readonly string[]): Line | undefined {
  const first = words.findIndex((word) => SHELLS.test(word));
  if (first < 0) return undefined;
  const joins = JOINS_REST.test(words[first] as string);
  for (let shell = first; shell < words.length && !joins; shell++) {
    const line = SHELLS.test(words[shell] as string) ? afterOptions(words, shell) : undefined;
    if (line) return line;
  }
  // `su app -c line`, `cmd /d /s /c line`: the flag comes later.
  const flag = words.findIndex((word, i) => i > first && RUN_FLAG.test(word));
  if (flag < 0 || flag + 1 >= words.length) return undefined;
  return { at: flag + 1, end: joins ? words.length : flag + 2 };
}
