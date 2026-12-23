import { programsIn, programsOf } from '@pengesa/core';
import { argumentsOf } from './command.ts';

/**
 * The programs a call starts, as it writes them. `undefined` for a line that
 * cannot be read whole, `null` for a call that Node itself refuses.
 */
export type Programs = readonly string[] | undefined | null;

/** The shells an application means by `shell: '/bin/bash'`. One from anywhere else is a program like others. */
const USUAL_SHELL = /^(?:\/(?:usr\/(?:local\/)?)?bin\/)?(?:ba|da|z|k|a)?sh$/;

/** The programs of a line. The shell Node starts for it is left out when it is the usual one. */
function inShell(line: string, option: unknown): Programs {
  const usual = process.platform === 'win32' ? (process.env.comspec ?? 'cmd.exe') : 'sh';
  const shell = typeof option === 'string' && option !== '' ? option : usual;
  const programs = programsIn(line, shell);
  return shell === usual || USUAL_SHELL.test(shell) ? programs : programs && [shell, ...programs];
}

/** `exec(line, options?)` and `execSync`. */
export function execPrograms(args: unknown[]): Programs {
  const options = args[1] as { shell?: unknown } | null | undefined;
  return typeof args[0] === 'string' ? inShell(args[0], options?.shell) : null;
}

/** `spawn(file, args?, options?)` and the `execFile` family. */
export function spawnPrograms(args: unknown[]): Programs {
  const file = args[0];
  if (typeof file !== 'string') return null;
  const { list, options } = argumentsOf(args);
  if (options.shell) return inShell([file, ...list].join(' '), options.shell);
  return programsOf(file, list);
}

/** `fork(module, args?, options?)`: Node, unless the call names another program. */
export function forkPrograms(args: unknown[]): Programs {
  const { execPath } = argumentsOf(args).options;
  // An empty one is Node too: `fork` takes its own path in its place.
  const other = typeof execPath === 'string' && execPath !== '' && execPath !== process.execPath;
  return [other ? execPath : 'node'];
}
