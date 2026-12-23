import { parseArgs } from 'node:util';
import type { Io } from '../output.ts';
import { detectProject } from '../project/detect.ts';
import { applyEntry } from './apply.ts';
import { edgeReason } from './edge.ts';
import { entryFiles } from './files.ts';
import { describeOutcome, headline, nextSteps } from './say/report.ts';

export const INIT_HELP = `Usage: pengesa init [--dry-run] [--edge | --no-edge]

Sets pengesa up in the app in the current folder, in monitor mode.
Creates the entry file it needs; a file that already exists is never
edited: init prints the lines to add instead. Safe to run twice.

  --dry-run   print what would be written, write nothing
  --edge      also create proxy.ts / middleware.ts (Edge or function host)
  --no-edge   do not, even if a Vercel or Cloudflare config is found
`;

/** `pengesa init`. Exit code 0, or 1 when there is no project to set up. */
export function init(argv: readonly string[], io: Io, cwd: string): number {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      'dry-run': { type: 'boolean' },
      edge: { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowNegative: true,
  });
  if (values.help) {
    io.out(INIT_HELP);
    return 0;
  }
  const project = detectProject(cwd);
  if (!project) {
    io.err(`No package.json in ${cwd}, or it cannot be read. Run init at the root of the app.\n`);
    return 1;
  }
  const edge = project.framework === 'next' ? edgeReason(cwd, values.edge) : undefined;
  io.out(`${headline(project, edge)}\n`);
  const done = entryFiles(project, edge !== undefined).map((entry) => {
    const outcome = applyEntry(cwd, entry, values['dry-run'] === true);
    io.out(`${describeOutcome(outcome, entry)}\n`);
    return outcome;
  });
  io.out(nextSteps(project, done));
  return 0;
}
