import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../output.ts';

function toPaste(programs: readonly string[]): string {
  return `commands: { allow: [${programs.map((name) => JSON.stringify(name).replace(/^"([^"'\\]*)"$/, "'$1'")).join(', ')}] }`;
}

/** What was started, while there is no list. */
function unlisted(programs: readonly string[], served: number): Line[] {
  if (programs.length)
    return [
      {
        level: 'note',
        text: `started while a request or a job was served: ${programs.join(', ')}. commands.allow is not set: no program is checked. If you know each of them:\n${toPaste(programs)}`,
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
          text: `not on commands.allow: ${outside.join(', ')}. If you know each of them:\n${toPaste([...list, ...outside])}`,
        },
      ]
    : [{ level: 'ok', text: `${programs.length} program(s) seen, all on commands.allow.` }];
  if (config.rules?.['shell.deny'] !== 'block' && !forcedByEnv)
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
  if (unreadCommands)
    lines.push({
      level: 'note',
      text: `${unreadCommands} command line(s) could not be read whole ($( ), parentheses, a variable set in front...): no list lets one through. Start the program with execFile() and its arguments as a list.`,
    });
  return lines;
}
