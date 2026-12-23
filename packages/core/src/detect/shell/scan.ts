// The pieces of shell syntax that take more than one character.
// https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html

// Characters the shell gives a meaning to outside quotes: separators,
// redirections, grouping, quotes, escapes, expansions, globs, history, the
// comment sign and the tilde. Anything else is part of a word.
const SPECIAL = ';&|<>(){}\'"\\$`*?[]!#~\n';
const SPACE = ' \t\r';
const NAME = /\$(?:[A-Za-z_][A-Za-z0-9_]*|[0-9@*#?$!-])/y;

export function isSpace(c: string): boolean {
  return SPACE.includes(c);
}

/** True for a character that is plain text outside quotes. */
export function isWordChar(c: string): boolean {
  return !SPECIAL.includes(c) && !SPACE.includes(c);
}

/** True for a character that is plain text inside double quotes. */
function isDoubleChar(c: string): boolean {
  return !'"\\$`'.includes(c);
}

/**
 * End of the plain text from `i` inside double quotes. A backslash there is text
 * too, in front of anything but the four characters above and a line break:
 * `"C:\app"` and `"\d+"` hold no syntax.
 */
export function doubleEnd(command: string, i: number): number {
  let end = i;
  for (; end < command.length; end++) {
    if (isDoubleChar(command[end] as string)) continue;
    const next = command[end + 1];
    if (command[end] !== '\\' || !next || next === '\n' || !isDoubleChar(next)) break;
  }
  return end;
}

/**
 * Length of the parameter expansion at `i`: `$name`, `$1`, `$?` or
 * `${...}`. 0 when the `$` starts a command substitution or stands alone.
 */
export function expansionLength(command: string, i: number): number {
  if (command[i + 1] === '{') {
    const close = command.indexOf('}', i + 2);
    return (close < 0 ? command.length : close + 1) - i;
  }
  NAME.lastIndex = i;
  return NAME.exec(command)?.[0].length ?? 0;
}

/** End of the run from `i` of characters for which `plain` holds. */
export function runEnd(command: string, i: number, plain: (c: string) => boolean): number {
  let end = i;
  while (end < command.length && plain(command[end] as string)) end++;
  return end;
}
