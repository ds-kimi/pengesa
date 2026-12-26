import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { applyEntry } from '../../init/apply.ts';
import { entryFiles } from '../../init/files.ts';
import type { Line } from '../../output.ts';
import type { Project } from '../../project/detect.ts';

/** Empty when the file cannot be read: Docker makes a folder named `.env` for a file that is not there to mount. */
function textOf(root: string, name: string): string {
  try {
    return readFileSync(join(root, name), 'utf8');
  } catch {
    return '';
  }
}

const RUNS_NODE = /(?:^|[\s"'[/&;])(?:node|nodemon|tsx|ts-node)(?=[\s"',]|$)/;

/** The files of a deployment that start a program, by the lines that do. */
const DEPLOYED = {
  Dockerfile: /^[ \t]*(?:CMD|ENTRYPOINT)\b.*/gim,
  Procfile: /^\w+:.*/gm,
};

/** What starts the app with Node and says nothing of pengesa. */
function bareStarts({ root, manifest }: Project): string[] {
  const scripts = Object.entries(manifest.scripts ?? {})
    .filter(([name, run]) => /^(?:start|dev|serve)(?::|$)/.test(name) && RUNS_NODE.test(run))
    .filter(([, run]) => !run.includes('pengesa'))
    .map(([name]) => `the script "${name}"`);
  const files = Object.entries(DEPLOYED).flatMap(([name, lines]) => {
    const text = textOf(root, name);
    // `NODE_OPTIONS` may load it for every line of the file.
    if (text.includes('pengesa')) return [];
    return text.match(lines)?.some((line) => RUNS_NODE.test(line)) ? [name] : [];
  });
  return [...scripts, ...files];
}

/**
 * The app runs with pengesa here, from a file that must be named on the command
 * line, and another command starts it without: `dev` has the flag, `start` does
 * not, and production has no protection. Not said when the app calls pengesa itself.
 */
export function bareStartLines(project: Project, snapshot: StatusSnapshot): Line[] {
  if (project.framework === 'next' || snapshot.mode === 'off') return [];
  const [entry] = entryFiles(project, false);
  const outcome = entry && applyEntry(project.root, entry, true);
  if (outcome?.kind !== 'set-up') return [];
  // `install()` brings no request rule: where some run, the app mounts the adapter too.
  const alone = textOf(project.root, outcome.path).includes('pengesa/node');
  const bare = alone && snapshot.requestRules ? [] : bareStarts(project);
  if (!bare.length) return [];
  return [
    {
      level: 'note',
      text: `${bare.join(', ')}: starts the app without ${outcome.path}. Unless NODE_OPTIONS or the code of the app loads pengesa, nothing is checked there. Add --import ./${outcome.path} after node.`,
    },
  ];
}

const SWITCH = /^[ \t]*(?:export[ \t]+)?PENGESA_MODE[ \t]*=[ \t]*["']?(off|monitor)\b/im;

/** The kill switch written in `.env`, and an app that runs as if it were not there. */
export function unreadSwitchLines(
  project: Project,
  snapshot: StatusSnapshot,
  alive: boolean,
): Line[] {
  const value = alive && !snapshot.forcedByEnv && SWITCH.exec(textOf(project.root, '.env'))?.[1];
  if (!value) return [];
  const line: Line = {
    level: 'warn',
    text: `.env sets PENGESA_MODE=${value}, and the running app did not get it: the mode is ${snapshot.mode}. Restart the app. If it reads .env itself (dotenv), that is after pengesa started: set the variable in the environment, or start with node --env-file=.env.`,
  };
  return [line];
}
