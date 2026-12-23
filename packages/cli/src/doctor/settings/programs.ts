import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../output.ts';

/** The app notes this many programs, and then no other. */
const FULL = 200;

/** A client may have chosen the name: one with a line break in it would write lines of its own here. */
const named = (programs: readonly string[]): string =>
  programs.map((name) => (/[\s\p{C}]/u.test(name) ? JSON.stringify(name) : name)).join(', ');

const KNOWN =
  'A program that an attack named is here too, refused or not. If you know each of them:';

function toPaste(programs: readonly string[]): string {
  return `commands: { allow: [${programs.map((name) => JSON.stringify(name).replace(/^"([^"'\\]*)"$/, "'$1'")).join(', ')}] }`;
}

/** What was started, while there is no list. */
function unlisted(programs: readonly string[], served: number): Line[] {
  if (programs.length)
    return [
      {
        level: 'note',
        text: `started while a request or a job was served: ${named(programs)}. commands.allow is not set: no program is checked. ${KNOWN}\n${toPaste(programs)}`,
      },
    ];
  if (!served) return [];
  return [
    {
      level: 'note',
      text: `none started while a request or a job was served. To hear of the first one: ${toPaste([])}`,
    },
  ];
}

/** What was started, against the list. */
function listed(programs: readonly string[], { config, forcedByEnv }: StatusSnapshot): Line[] {
  const list = config.commands?.allow ?? [];
  const outside = programs.filter((program) => !list.includes(program));
  const lines: Line[] = outside.length
    ? [
        {
          level: 'warn',
          text: `not on commands.allow: ${named(outside)}. ${KNOWN}\n${toPaste([...list, ...outside])}`,
        },
      ]
    : [{ level: 'ok', text: `${programs.length} program(s) seen, all on commands.allow.` }];
  const action = config.rules?.['shell.deny'];
  if (action === 'off')
    lines.push({
      level: 'warn',
      text: `rules['shell.deny'] is 'off': a program that is not on the list starts, and nothing reports it.`,
    });
  else if (action !== 'block' && !forcedByEnv)
    lines.push({
      level: 'note',
      text: `a program that is not on the list is reported and starts all the same. To refuse it: rules: { 'shell.deny': 'block' }`,
    });
  return lines;
}

/**
 * The programs the app started, against `commands.allow` when it is set, so
 * the list can be written from what the app really does.
 */
export function programLines(snapshot: StatusSnapshot): Line[] {
  const { programs, unreadCommands, config, mode, requests } = snapshot;
  // An older version, or an app that leaves `child_process` alone, has nothing to say.
  if (!programs || mode === 'off') return [];
  if (!snapshot.hooks.some(({ name }) => name === 'child_process')) return [];
  const lines = config.commands?.allow
    ? listed(programs, snapshot)
    : unlisted(programs, unreadCommands ? 0 : requests.seen);
  if (programs.length >= FULL)
    lines.push({
      level: 'note',
      text: `the app notes ${FULL} programs and no more: others may have been started, and are not in this list.`,
    });
  if (unreadCommands)
    lines.push({
      level: 'note',
      text: `${unreadCommands} command line(s) could not be read whole ($( ), parentheses, a variable set in front...): no list lets one through. Start the program with execFile() and its arguments as a list.`,
    });
  return lines;
}
