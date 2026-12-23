import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { type Label, parseJson, type ReplayCase, toCase } from './cases/case.ts';

export type { ReplayCase } from './cases/case.ts';

// The layout of the repository's own corpus: the folder gives the label.
const CORPUS_FOLDERS: Record<string, Label> = {
  attacks: 'attack',
  bypass: 'attack',
  benign: 'benign',
};

function parseFile(file: string): unknown[] {
  const text = readFileSync(file, 'utf8');
  if (extname(file) === '.jsonl')
    return text
      .split('\n')
      .filter((line) => line.trim())
      .map((line, i) => parseJson(line, `${basename(file)}[${i}]`));
  const data = parseJson(text, basename(file));
  return Array.isArray(data) ? data : [data];
}

function filesIn(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json') || name.endsWith('.jsonl'))
    .sort()
    .map((name) => join(dir, name));
}

/**
 * Reads recorded requests from a `.json` file (one case or an array), a
 * `.jsonl` file (one case per line), or a folder of those. A folder with
 * `attacks/`, `bypass/` and `benign/` inside is read as a corpus in the
 * repository's layout. Throws with the file and index of a bad case.
 */
export function loadCases(path: string): ReplayCase[] {
  if (!statSync(path).isDirectory())
    return parseFile(path).map((raw, i) => toCase(raw, path, i, undefined));
  const sources: Array<[string, Label]> = Object.entries(CORPUS_FOLDERS)
    .filter(([folder]) => statSync(join(path, folder), { throwIfNoEntry: false })?.isDirectory())
    .flatMap(([folder, label]) =>
      filesIn(join(path, folder)).map((f): [string, Label] => [f, label]),
    );
  if (!sources.length) sources.push(...filesIn(path).map((f): [string, Label] => [f, undefined]));
  return sources.flatMap(([file, label]) =>
    parseFile(file).map((raw, i) => toCase(raw, file, i, label)),
  );
}
