import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { insideProject } from '../../project/inside.ts';
import { withBlock, withoutBlock } from './text.ts';

const AGENTS = 'AGENTS.md';
const CLAUDE_FILES = ['CLAUDE.md', '.claude/CLAUDE.md'];
/** A `CLAUDE.md` that only points at the instructions every agent reads. */
const POINTER = '@AGENTS.md\n';

/** One file to write, or to delete when `after` is undefined. */
export interface Edit {
  /** From the root of the project. */
  file: string;
  before: string | undefined;
  after: string | undefined;
}

/** The text of a file; undefined when there is none. Throws when writing it back would change it. */
function read(root: string, file: string): string | undefined {
  const path = insideProject(root, file);
  if (!existsSync(path)) return undefined;
  const bytes = readFileSync(path);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes)) throw new Error(`${file} is not UTF-8 text`);
  return text;
}

/**
 * What adding or updating the block changes. `AGENTS.md` holds it, or
 * `CLAUDE.md` when the project has one that does not import the other. A
 * project with both apart has two kinds of agent, and gets it in both.
 */
export function addEdits(root: string): Edit[] {
  const agents = read(root, AGENTS);
  const claude = CLAUDE_FILES.find((file) => existsSync(join(root, file)));
  const text = claude && read(root, claude);
  const imports = /^[ \t]{0,3}@(?:\.{1,2}\/)?AGENTS\.md\b/m.test(text ?? '') || text === agents;
  const edits: Edit[] = [];
  const add = (file: string, before: string | undefined) =>
    edits.push({ file, before, after: withBlock(before ?? '', file) });
  if (!claude || imports || agents !== undefined) add(AGENTS, agents);
  if (claude && !imports) add(claude, text);
  if (!claude && existsSync(join(root, '.claude')))
    edits.push({ file: 'CLAUDE.md', before: read(root, 'CLAUDE.md'), after: POINTER });
  return edits.filter(({ before, after }) => before !== after);
}

/** What taking the block out changes. A file that held nothing else goes away. */
export function removeEdits(root: string): Edit[] {
  const edits = [AGENTS, ...CLAUDE_FILES].flatMap((file): Edit[] => {
    const before = read(root, file);
    const after = before && withoutBlock(before, file);
    return before === after ? [] : [{ file, before, after: after || undefined }];
  });
  const claude = read(root, 'CLAUDE.md');
  const alone = edits.some(({ file, after }) => file === AGENTS && after === undefined);
  if (alone && claude === POINTER)
    edits.push({ file: 'CLAUDE.md', before: claude, after: undefined });
  return edits;
}

/** Writes the edits. The question before it can stay open for minutes, with the file in an editor. */
export function applyEdits(root: string, edits: readonly Edit[]): void {
  const changed = edits.find(({ file, before }) => read(root, file) !== before);
  if (changed) throw new Error(`${changed.file} changed in the meantime. Run the command again.`);
  for (const { file, after } of edits) {
    const path = resolve(root, file);
    if (after === undefined) rmSync(path);
    else writeFileSync(path, after);
  }
}
