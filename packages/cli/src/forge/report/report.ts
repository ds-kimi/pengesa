import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Io } from '../../output.ts';
import { boundsOf, writeInside } from '../../project/inside.ts';
import { proofOf } from '../check/proof.ts';
import { FORGE_FOLDER, makeFolder, mapApp } from '../map/map.ts';
import { coverage } from './facts/coverage.ts';
import { factsOf } from './facts/facts.ts';
import { reportMarkdown } from './markdown.ts';
import { reportPage } from './page/page.ts';

export const REPORT_HELP: string = `Usage: pengesa forge report [--out <folder>] [--name <text>] [--details]

Writes what forge map and forge check found as one HTML page, report.html,
and as Markdown, report.md: what the ways in may reach, who looks after them,
the detectors and their proof, and what stays open. The page loads nothing
from outside and has no script.

It is made to be shared: counts and the names of the detectors, no route, no
file, no query, no value from a case.

  --out        Folder to write in. Default: ${FORGE_FOLDER}/
  --name       Name of the app on the page. Default: the one in package.json
  --details    Also name the routes, the code and the ways in nobody watches.
               For your team, not to be published
  --traffic    As for forge check
  --config     As for forge check
`;

const OPTIONS = {
  out: { type: 'string' },
  name: { type: 'string' },
  details: { type: 'boolean' },
  traffic: { type: 'string' },
  config: { type: 'string' },
  help: { type: 'boolean' },
} as const;

/** `pengesa forge report`. */
export async function forgeReport(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values } = parseArgs({ args: [...argv], options: OPTIONS });
  if (values.help) {
    io.out(REPORT_HELP);
    return 0;
  }
  const { map, signed, unnamed } = mapApp(cwd);
  const proof = await proofOf(cwd, { traffic: values.traffic, config: values.config });
  const inUse = proof.results.filter(({ wired, verdict }) => wired && verdict === 'proved');
  const proved = proof.loaded.flatMap(({ file, detector }) =>
    detector && inUse.some((one) => one.file === file) ? [detector] : [],
  );
  const covered = coverage(cwd, signed, proved);
  const details = values.details ?? false;
  const facts = factsOf({ map, unnamed, covered, proof }, values.name ?? map.app.name, details);
  if (values.out === undefined) makeFolder(cwd);
  const folder = resolve(cwd, values.out ?? FORGE_FOLDER);
  const bounds = boundsOf(cwd, folder);
  writeInside(bounds, join(folder, 'report.html'), reportPage(facts));
  writeInside(bounds, join(folder, 'report.md'), reportMarkdown(facts));
  const shown = values.out ?? FORGE_FOLDER;
  io.out(`  Written to ${join(shown, 'report.html')} and ${join(shown, 'report.md')}\n`);
  io.out(
    details
      ? '  With --details it names the ways in nobody watches: do not publish it.\n'
      : '  No route, file or value is in it. Read it once before you share it.\n',
  );
  return 0;
}
