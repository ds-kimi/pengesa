import { commandsOf } from '../project/commands.ts';
import type { Project } from '../project/detect.ts';
import type { Outcome } from './apply.ts';
import type { EntryFile } from './files.ts';

const LABELS: Record<string, string> = {
  next: 'Next.js',
  express: 'Express',
  fastify: 'Fastify',
  hono: 'Hono',
  koa: 'Koa',
  node: 'Node',
};

/** First line: what `init` takes the project to be, so a wrong guess shows. */
export function headline(project: Project, edge: string | undefined): string {
  const version = project.frameworkVersion ? ` ${project.frameworkVersion}` : '';
  const language = project.typescript ? 'TypeScript' : 'JavaScript';
  const parts = [`${LABELS[project.framework]}${version}`, project.packageManager, language];
  const where = edge ? `\nEdge or function host: ${edge}` : '';
  return `pengesa init: ${parts.join(', ')}${where}\n`;
}

const indent = (text: string) => text.replace(/^(?=.)/gm, '    ');

/** One block per file: created, already set up, or the lines to add by hand. */
export function describeOutcome(outcome: Outcome, entry: EntryFile): string {
  switch (outcome.kind) {
    case 'created':
      return `  created    ${outcome.path}: ${entry.purpose}`;
    case 'would-create':
      return `  would create ${outcome.path}: ${entry.purpose}\n\n${indent(entry.content)}`;
    case 'set-up':
      return `  unchanged  ${outcome.path} already uses pengesa`;
    case 'add-lines':
      return `  exists     ${outcome.path}: not edited. Add these lines:\n\n${indent(entry.lines)}\n`;
  }
}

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

/** The steps after `init`, numbered, in the project's package manager. */
export function nextSteps(project: Project, outcomes: readonly Outcome[]): string {
  const commands = commandsOf(project.packageManager);
  const dev = project.manifest.scripts?.dev ? commands.run('dev') : commands.run('start');
  // The file may be there under another name, and Node stops on one that is not.
  const file = outcomes[0]?.path ?? 'pengesa.mjs';
  const preload = project.framework === 'next' ? undefined : preloadStep(project, file);
  const other = project.framework === 'next' ? undefined : devStep(project, file);
  const steps = [
    ...(project.hasPengesa ? [] : [commands.add]),
    ...(preload ? [preload] : []),
    ...(other ? [other] : []),
    `Run the app (${dev}) and use it. Attacks are reported on stdout as JSON lines.`,
    `${commands.exec} doctor: what is hooked, and what has seen a real call.`,
    `${commands.exec} replay <recorded requests>, then turn blocking on: set mode: 'block' and name each detection rule in rules. The mode alone blocks no injection; doctor prints the lines to paste.`,
  ];
  const list = steps.map((step, i) => `  ${i + 1}. ${step}`).join('\n');
  // A file that was there may block already: init has not read what it asks for.
  const kept = outcomes.some(({ kind }) => kind === 'set-up');
  const mode = kept
    ? `The mode stays what your file says; ${commands.exec} doctor shows it once the app has run.`
    : 'Mode is monitor: attacks are reported, nothing is blocked.';
  return `\n${mode}\n\nNext steps:\n${list}\n`;
}
