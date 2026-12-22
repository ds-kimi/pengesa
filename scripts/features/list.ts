import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const root: string = join(import.meta.dirname, '../..');
export const LIST = 'docs/features.json';

/** Reads a file by its path from the root of the repository. */
export type Read = (path: string) => string;
export const readFile: Read = (path) => readFileSync(join(root, path), 'utf8');

/** What a feature is made of in the code. */
export const PARTS = ['exports', 'commands', 'options', 'rules', 'adapters', 'drivers'] as const;
export type Part = (typeof PARTS)[number];

/** One row of the table that says what works where. */
export interface Run {
  app: string;
  /** The npm package whose supported versions are written behind the name. */
  package?: string;
  runtime: string;
  /** Request, sink and developer layer. */
  layers: [string, string, string];
  entry: string;
}

export interface Feature extends Partial<Record<Part, string[]>> {
  id: string;
  name: string;
  text: string;
  /** The version it came in, or `next` until it is released. */
  since: string;
  /** What a released feature gets with the next version, by the names in its parts. */
  next?: string[];
  /** From the root of the repository, with the heading when it is not the whole page. */
  guide: string;
  runs?: Run[];
}

export const features = (read: Read = readFile): Feature[] => JSON.parse(read(LIST));

/** Everything a feature is made of, whatever its kind. */
export const partsOf = (one: Feature): string[] => PARTS.flatMap((part) => one[part] ?? []);

/** Something out of step, with what to do about it. */
export type Problem = string;
