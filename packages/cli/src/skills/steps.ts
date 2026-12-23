import { relative, sep } from 'node:path';
import type { Io } from '../output.ts';
import { boundsOf, insideProject } from '../project/inside.ts';
import { agree, type Consent } from './agree.ts';
import { addEdits, applyEdits, removeEdits } from './block/edits.ts';
import { editsText } from './block/print.ts';
import { applyCopy, copyText, planCopy } from './copy/copy.ts';
import { presentIn, removeFrom } from './copy/remove.ts';
import { CLAUDE, SHARED } from './places.ts';
import { SKILLS, shippedFiles } from './shipped.ts';

const nameOf = (root: string, path: string) => relative(root, path).split(sep).join('/') || '.';

const NEXT = `
  Say to your agent, for example:

${SKILLS.map(([name, when]) => `    Use the ${`${name} skill.`.padEnd(24)} ${when}\n`).join('')}`;

/** Copies the skills into each folder. Returns the exit code. */
export async function copySkills(
  root: string,
  folders: readonly string[],
  io: Io,
  consent: Consent,
): Promise<number> {
  const files = shippedFiles();
  const plans = folders.map((folder) => ({
    folder,
    copies: planCopy(boundsOf(root, folder), folder, files),
  }));
  for (const { folder, copies } of plans) io.out(`  ${nameOf(root, folder)}/\n${copyText(copies)}`);
  const all = plans.flatMap(({ copies }) => copies);
  if (all.every(({ change }) => change === 'none')) {
    io.out(NEXT);
    return 0;
  }
  const answer = await agree('Copy these skills into the project?', io, consent);
  if (answer !== 'yes') return answer === 'no' ? 0 : 1;
  applyCopy(all);
  io.out(`\n  Copied. They are plain Markdown: read them, and commit them.\n${NEXT}`);
  return 0;
}

/** Adds the block to the instructions of the project, or brings it up to date. */
export async function addInstructions(root: string, io: Io, consent: Consent): Promise<number> {
  const edits = addEdits(root);
  if (!edits.length) {
    io.out('\n  The instructions for coding agents are up to date.\n');
    return 0;
  }
  io.out(`\n${editsText(edits, true)}`);
  const answer = await agree('Write this block?', io, consent);
  if (answer !== 'yes') return answer === 'no' ? 0 : 1;
  applyEdits(root, edits);
  io.out(`\n  Written: ${edits.map(({ file }) => file).join(', ')}\n`);
  return 0;
}

/** Takes out what the other two wrote. */
export async function removeAll(
  root: string,
  own: readonly string[] | undefined,
  io: Io,
  consent: Consent,
): Promise<number> {
  const files = shippedFiles();
  const folders = own ?? [SHARED, CLAUDE].map((folder) => insideProject(root, folder));
  const present = folders.flatMap((folder) => presentIn(folder, files));
  const edits = removeEdits(root);
  if (!present.length && !edits.length) {
    io.out('  No skill and no block of pengesa in this project.\n');
    return 0;
  }
  io.out(present.map((path) => `    ${nameOf(root, path)}/\n`).join(''));
  if (edits.length) io.out(editsText(edits, false));
  const answer = await agree('Remove these?', io, consent);
  if (answer !== 'yes') return answer === 'no' ? 0 : 1;
  // First: it takes out nothing when a file changed since the question.
  applyEdits(root, edits);
  const left = folders.flatMap((folder) => removeFrom(boundsOf(root, folder), folder, files));
  io.out('\n  Removed. pengesa/ stays: the rules and the detectors are yours.\n');
  for (const path of left) io.out(`    left, not from pengesa: ${nameOf(root, path)}\n`);
  return 0;
}
