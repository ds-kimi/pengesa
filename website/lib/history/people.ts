import type { Author } from '../blog/authors.ts';
import { git } from './git.ts';

/** Somebody who helped. There is never an e-mail address in it. */
export interface Person {
  name: string;
  github?: string;
}

/** GitHub writes the name of the profile in the private address that it gives to people. */
function profileIn(address: string): string | undefined {
  return address.match(/^(?:\d+\+)?([a-z\d-]+)@users\.noreply\.github\.com$/i)?.[1];
}

/** People of the history, first come first, then the authors of posts. A program is not one. */
export function peopleOf(log: string, known: Author[], writing: ReadonlySet<string>): Person[] {
  const people = new Map<string, Person>();
  for (const line of log.split('\n').filter(Boolean)) {
    const [name = '', address = ''] = line.split('\0');
    if (/\[bot\]/.test(name + address)) continue;
    const github = profileIn(address);
    const chosen = known.find((one) => one.github === github)?.name;
    const shown = chosen ?? name.replace(/\S+@\S+/g, '').trim();
    people.set(github ?? shown, github ? { name: shown, github } : { name: shown });
  }
  for (const { github, name } of known) {
    if (writing.has(github)) people.set(github, { name, github });
  }
  return [...people.values()].filter(({ name }) => name);
}

/** The day somebody new came: before it, the list was another one. */
export function newestPersonDay(): string | undefined {
  const seen = new Map<string, string>();
  for (const line of git('log', '--reverse', '--format=%aE %cs').split('\n').filter(Boolean)) {
    const [address = '', day = ''] = line.split(' ');
    if (!/\[bot\]/.test(line) && !seen.has(address)) seen.set(address, day);
  }
  return [...seen.values()].toSorted().at(-1);
}

/** `known` gives people the name they chose, `writing` are those with an article to read. */
export function readPeople(known: Author[], writing: ReadonlySet<string>): Person[] {
  return peopleOf(git('log', '--reverse', '--format=%aN%x00%aE'), known, writing);
}
