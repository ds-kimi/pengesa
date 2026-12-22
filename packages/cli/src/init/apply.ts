import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { insideProject } from '../project/inside.ts';
import type { EntryFile } from './files.ts';

export type Outcome =
  | { kind: 'created' | 'would-create' | 'set-up'; path: string }
  | { kind: 'add-lines'; path: string };

/**
 * Creates the file when no file by any of its names exists. When one does,
 * it is never edited: a file that already mentions pengesa is left as it
 * is, any other gets the lines to add printed. That is what makes `init`
 * safe to run twice.
 */
export function applyEntry(root: string, entry: EntryFile, dryRun: boolean): Outcome {
  const existing = entry.aliases.find((name) => existsSync(join(root, name)));
  if (existing) {
    const text = readFileSync(join(root, existing), 'utf8');
    return { kind: text.includes('pengesa') ? 'set-up' : 'add-lines', path: existing };
  }
  if (dryRun) return { kind: 'would-create', path: entry.path };
  writeFileSync(insideProject(root, entry.path), entry.content, { flag: 'wx' });
  return { kind: 'created', path: entry.path };
}
