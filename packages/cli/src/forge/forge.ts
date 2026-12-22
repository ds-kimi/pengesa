import type { Io } from '../output.ts';
import { forgeMap, MAP_HELP } from './map/map.ts';

export const FORGE_HELP: string = `Usage: pengesa forge <map> [options]

Detectors written for this one app, and proved.

  map    List the ways into this app and the dangerous calls they may reach

Run pengesa forge <command> --help for its options.
`;

const COMMANDS: Record<
  string,
  (argv: readonly string[], io: Io, cwd: string) => number | Promise<number>
> = {
  map: forgeMap,
};

/** `pengesa forge`. */
export function forge(argv: readonly string[], io: Io, cwd: string): number | Promise<number> {
  const [name = '--help', ...rest] = argv;
  if (name === '--help' || name === '-h' || name === 'help') {
    io.out(rest[0] === 'map' ? MAP_HELP : FORGE_HELP);
    return 0;
  }
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (command) return command(rest, io, cwd);
  io.err(`Unknown command: forge ${name}\n\n${FORGE_HELP}`);
  return 1;
}
