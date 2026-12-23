import type { Project } from '../../project/detect.ts';

/**
 * How to load the preload file. When the start script is a plain `node`
 * call, the exact new script is printed; anything else gets the flag, and
 * one that loads pengesa already gets nothing.
 */
function preloadStep(project: Project, file: string): string | undefined {
  const start = project.manifest.scripts?.start;
  if (start?.includes('pengesa')) return undefined;
  if (start?.startsWith('node '))
    return `Load pengesa first. In package.json:\n       "start": ${JSON.stringify(`node --import ./${file} ${start.slice(5)}`)}`;
  return `Start the app with node --import ./${file} <your entry file>`;
}

/** The other script, which the next step tells to run: without the flag it runs unprotected. */
function devStep({ manifest }: Project, file: string): string | undefined {
  const dev = manifest.scripts?.dev;
  if (!dev || dev.includes('pengesa')) return undefined;
  return `The script "dev" starts the app too: give its node the same --import ./${file}, or it runs without pengesa.`;
}

/** What to change so that the app loads `file` first. Next.js does it by itself. */
export function loadSteps(project: Project, file: string): string[] {
  if (project.framework === 'next') return [];
  return [preloadStep(project, file), devStep(project, file)].filter((step) => step !== undefined);
}
