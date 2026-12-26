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
 * Where the first POSIX shell that is given a line has it, from its own
 * options: `c` may stand anywhere in a group (`-ceu`), and the line is the
 * first word after all of them. Read from the end, so that each word is read
 * once: a client whose value is split into arguments can send `sh -o` by the
 * thousand, and each of them would read all that follow.
 */
function afterOptions(words: readonly string[]): number | undefined {
  let line: number | undefined;
  const last = words.length;
  // For options that begin at a word: where they end, and whether one is `c`.
  const stops = new Uint32Array(last + 1).fill(last);
  const runs = new Uint8Array(last + 1);
  for (let i = last - 1; i >= 0; i--) {
    const word = words[i] as string;
    const stop = stops[i + 1] as number;
    if (runs[i + 1] && stop < last && SHELLS.test(word)) line = stop;
    // A dash alone ends the options as two do.
    if (word === '--' || word === '-') stops[i] = i + 1;
    else if (/^[-+]./s.test(word)) {
      const next = Math.min(i + 1 + takes(word), last);
      stops[i] = stops[next] as number;
      runs[i] = /^-[A-Za-z]*c/.test(word) && !LONG.test(word) ? 1 : (runs[next] as number);
    } else stops[i] = i;
  }
  return line;
}

/** The line that a shell among the words is given, if any. */
export function lineIn(words: readonly string[]): Line | undefined {
  const first = words.findIndex((word) => SHELLS.test(word));
  if (first < 0) return undefined;
  const joins = JOINS_REST.test(words[first] as string);
  const line = joins ? undefined : afterOptions(words);
  if (line !== undefined) return { at: line, end: line + 1 };
  // `su app -c line`, `cmd /d /s /c line`: the flag comes later.
  const flag = words.findIndex((word, i) => i > first && RUN_FLAG.test(word));
  if (flag < 0 || flag + 1 >= words.length) return undefined;
  return { at: flag + 1, end: joins ? words.length : flag + 2 };
}
