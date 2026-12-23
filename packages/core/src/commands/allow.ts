import { isObject, isStringList, show } from '../config/values.ts';

/** What is wrong with one entry, or undefined. */
function problemOf(entry: string): string | undefined {
  if (entry === '' || entry !== entry.trim()) return `"${entry}" is not the name of a program`;
  // A path may hold a space; a name with one is a command line.
  if (/\s/.test(entry) && !/[\\/]/.test(entry))
    return `"${entry}" must be the program alone, without its arguments`;
  return undefined;
}

/**
 * Reads `commands`: the programs the app may start, or undefined when they are
 * not checked at all. An entry is compared as written with what the call names,
 * so a name never stands for a path that ends in it.
 */
export function readCommands(raw: unknown, problems: string[]): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) {
    problems.push('commands must be an object like { allow: ["ffmpeg", "/usr/bin/git"] }');
    return undefined;
  }
  for (const key of Object.keys(raw))
    if (key !== 'allow') problems.push(`commands: unknown option "${key}"`);
  if (!isStringList(raw.allow)) {
    problems.push(`commands.allow must be a list of programs (got ${show(raw.allow)})`);
    return undefined;
  }
  for (const entry of raw.allow) {
    const problem = problemOf(entry);
    if (problem) problems.push(`commands.allow: ${problem}`);
  }
  return [...raw.allow];
}
