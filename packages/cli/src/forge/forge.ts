import { type Io, terminalSafe } from '../output.ts';
import { CHECK_HELP, forgeCheck } from './check/check.ts';
import { forgeMap, MAP_HELP } from './map/map.ts';
import { forgeReport, REPORT_HELP } from './report/report.ts';

export const FORGE_HELP: string = `Usage: pengesa forge <map | check | report> [options]

Detectors written for this one app, and proved.

  map     List the ways into this app and the dangerous calls they may reach
  check   Prove the detectors of this app against their own cases
  report  Write a page about both that can be shared

Run pengesa forge <command> --help for its options.
`;

type Command = (argv: readonly string[], io: Io, cwd: string) => Promise<number>;

const COMMANDS: Readonly<Record<string, [Command, string]>> = {
  map: [forgeMap, MAP_HELP],
  check: [forgeCheck, CHECK_HELP],
  report: [forgeReport, REPORT_HELP],
};

/** `pengesa forge`. */
export function forge(argv: readonly string[], io: Io, cwd: string): number | Promise<number> {
  const [name = '--help', ...rest] = argv;
  const commandOf = (word = '') => (Object.hasOwn(COMMANDS, word) ? COMMANDS[word] : undefined);
  if (name === '--help' || name === '-h' || name === 'help') {
    io.out(commandOf(rest[0])?.[1] ?? FORGE_HELP);
    return 0;
  }
  const command = commandOf(name);
  // Everything these commands print can hold text of the repository.
  const safe: Io = { ...io, out: (text) => io.out(terminalSafe(text)) };
  if (command) return command[0](rest, safe, cwd);
  io.err(`Unknown command: forge ${name}\n\n${FORGE_HELP}`);
  return 1;
}
