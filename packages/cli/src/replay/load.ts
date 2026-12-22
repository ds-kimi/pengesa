import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { RequestLike, SinkCall } from '@pengesa/core';

/** A recorded request to replay. Only `request` is required. */
export interface ReplayCase {
  id: string;
  label?: 'attack' | 'benign' | undefined;
  request: RequestLike;
  sink?: SinkCall | undefined;
  /** The ids given to `setUser` and `setTenant`, for the detectors of the app. */
  user?: string | undefined;
  tenant?: string | undefined;
}

type Label = ReplayCase['label'];

// The layout of the repository's own corpus: the folder gives the label.
const CORPUS_FOLDERS: Record<string, Label> = {
  attacks: 'attack',
  bypass: 'attack',
  benign: 'benign',
};

const SINKS: ReadonlyArray<SinkCall['kind']> = [
  'sql',
  'shell',
  'argv',
  'path',
  'nosql',
  'outbound',
  'code',
  'tenant',
  'html',
  'template',
  'log',
  'assign',
];

function parse(text: string, where: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`${where}: ${(error as Error).message}`);
  }
}

function parseFile(file: string): unknown[] {
  const text = readFileSync(file, 'utf8');
  if (extname(file) === '.jsonl')
    return text
      .split('\n')
      .filter((line) => line.trim())
      .map((line, i) => parse(line, `${basename(file)}[${i}]`));
  const data = parse(text, basename(file));
  return Array.isArray(data) ? data : [data];
}

/** Checks the one field a case needs and fills in an id and a label. */
function toCase(raw: unknown, file: string, index: number, label: Label): ReplayCase {
  const entry = raw as Partial<ReplayCase> | null;
  const where = `${basename(file)}[${index}]`;
  if (!entry || typeof entry.request?.url !== 'string')
    throw new Error(`${where}: a case needs request.url (the URL as received, e.g. "/search?q=1")`);
  if (entry.sink && (!SINKS.includes(entry.sink.kind) || entry.sink.argument === undefined))
    throw new Error(
      `${where}: sink is the call the app makes, as { "kind": "sql", "argument": "SELECT ..." }; kinds: ${SINKS.join(', ')}`,
    );
  const request = { ...entry.request, method: entry.request.method ?? 'GET' };
  const { id = where, sink, user, tenant } = entry;
  return { id, label: entry.label ?? label, request, sink, user, tenant };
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
