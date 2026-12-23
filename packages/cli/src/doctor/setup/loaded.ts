import { applyEntry } from '../../init/apply.ts';
import { entryFiles } from '../../init/files.ts';
import type { Line } from '../../output.ts';
import { commandsOf } from '../../project/commands.ts';
import type { Project } from '../../project/detect.ts';

/** Next runs `instrumentation` by itself, and only from one folder. */
function nextLine(project: Project): Line | undefined {
  const [entry] = entryFiles(project, false);
  const outcome = entry && applyEntry(project.root, entry, true);
  if (!outcome || outcome.kind === 'set-up') return undefined;
  const { exec } = commandsOf(project.packageManager);
  const text =
    outcome.kind === 'add-lines'
      ? `${outcome.path} does not mention pengesa`
      : `there is no ${outcome.path}, the file from which Next.js starts pengesa`;
  return { level: 'note', text: `Not set up: ${text}. Run ${exec} init.` };
}

/**
 * Why no running app was found, when the files of the project say it: the app
 * runs, and pengesa was never loaded in it. A container or a server of its own
 * may load it in another way, so these are notes and no warning.
 */
export function notLoadedLines(project: Project): Line[] {
  if (project.framework === 'next') return [nextLine(project)].filter((line) => line !== undefined);
  const [entry] = entryFiles(project, false);
  const outcome = entry && applyEntry(project.root, entry, true);
  const scripts = Object.values(project.manifest.scripts ?? {});
  if (outcome?.kind !== 'set-up' || scripts.some((script) => script.includes('pengesa'))) return [];
  return [
    {
      level: 'note',
      text: `${outcome.path} is there, but no script of package.json loads it. Unless the code of the app calls pengesa too, it has no protection started that way: start it with node --import ./${outcome.path} <your entry file>.`,
    },
  ];
}
