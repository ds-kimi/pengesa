import { VERSION } from '@pengesa/core';
import { AI_HELP, ai } from './ai/ai.ts';
import { DASHBOARD_HELP, dashboard } from './dashboard/dashboard.ts';
import { DOCTOR_HELP, doctor } from './doctor/doctor.ts';
import { FORGE_HELP, forge } from './forge/forge.ts';
import { HELP } from './help.ts';
import { INIT_HELP, init } from './init/init.ts';
import { type Io, terminalSafe } from './output.ts';
import { REPLAY_HELP, replay } from './replay/replay.ts';
import { REPORT_HELP, report } from './report/report.ts';
import { ROUTES_HELP, routes } from './routes/routes.ts';
import { SKILLS_HELP, skills } from './skills/skills.ts';

export type { Io } from './output.ts';

type Command = (argv: readonly string[], io: Io, cwd: string) => number | Promise<number>;

const COMMANDS: Record<string, [Command, string]> = {
  init: [init, INIT_HELP],
  doctor: [doctor, DOCTOR_HELP],
  replay: [replay, REPLAY_HELP],
  dashboard: [dashboard, DASHBOARD_HELP],
  report: [report, REPORT_HELP],
  routes: [routes, ROUTES_HELP],
  forge: [forge, FORGE_HELP],
  skills: [skills, SKILLS_HELP],
  ai: [ai, AI_HELP],
};

function help(topic: string | undefined, io: Io): number {
  io.out(COMMANDS[topic ?? '']?.[1] ?? HELP);
  return 0;
}

/**
 * Runs the command line and returns the exit code. A command that fails
 * prints its message, not a stack: the reader is setting up an app, and
 * every message names what to change.
 */
export async function run(
  argv: readonly string[],
  terminal: Io,
  cwd: string = process.cwd(),
): Promise<number> {
  // Paths, values and names in the output were chosen by clients.
  const io: Io = {
    ...terminal,
    out: (text) => terminal.out(terminalSafe(text)),
    err: (text) => terminal.err(terminalSafe(text)),
  };
  const [name = 'help', ...rest] = argv;
  if (name === 'help' || name === '--help' || name === '-h') return help(rest[0], io);
  if (name === 'version' || name === '--version' || name === '-v') {
    io.out(`${VERSION}\n`);
    return 0;
  }
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) {
    io.err(`Unknown command: ${name}\n\n${HELP}`);
    return 1;
  }
  try {
    return await command[0](rest, io, cwd);
  } catch (error) {
    io.err(`pengesa ${name}: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
