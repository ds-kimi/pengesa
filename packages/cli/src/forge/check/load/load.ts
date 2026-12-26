import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  checkCases,
  checkDetectors,
  type Detector,
  type DetectorCases,
  type DetectorKind,
} from '@pengesa/core';
import { type Known, readFiles } from '../source/files.ts';
import { DETECTORS, type Files, findDetectors } from './find.ts';
import { withResolver } from './resolver.ts';

/** One detector with its cases, or what keeps it from being tried. */
export interface Loaded extends Files {
  /** Its id, or its file when it could not be loaded. */
  id: string;
  detector?: Detector;
  cases?: DetectorCases;
  problems: string[];
}

/** Stops with what to do when this Node cannot run the files. */
function needTypeScript(files: readonly Files[]): void {
  if (process.features.typescript || !files.some(({ file }) => /ts$/.test(file))) return;
  throw new Error(
    `the detectors are TypeScript, which Node ${process.versions.node} does not run by itself. ` +
      'Use Node 22.18 or later, or set NODE_OPTIONS=--experimental-strip-types on Node 22.15 to 22.17.',
  );
}

async function defaultOf(root: string, file: string): Promise<unknown> {
  const url = pathToFileURL(join(root, file)).href;
  return ((await import(url)) as { default?: unknown }).default;
}

function casesProblems(detector: Detector, cases: Partial<DetectorCases> | undefined): string[] {
  if (cases?.detector?.id !== detector.id)
    return [
      'the cases file must have `export default defineCases(detector, ...)` for this detector',
    ];
  const kind: DetectorKind = detector.on;
  return [
    ...checkCases(kind, cases.attacks, 'attacks'),
    ...checkCases(kind, cases.normal, 'normal'),
  ];
}

/** What is common to all the detectors of an app. */
interface Seen {
  /** The files that may run. */
  accepted: Set<string>;
  known: Known;
}

/** Loads one detector. Its files are read and accepted before any of them runs. */
async function loadOne(root: string, files: Files, { accepted, known }: Seen): Promise<Loaded> {
  const found: Loaded = { ...files, id: files.file, problems: [] };
  if (files.refused) return { ...found, problems: [files.refused] };
  const folder = join(root, DETECTORS);
  const both = [files.file, ...(files.casesFile ? [files.casesFile] : [])];
  const sources = both.map((file) => readFiles(root, folder, join(root, file), known));
  found.problems = [...new Set(sources.flatMap(({ problems }) => problems))];
  if (found.problems.length) return found;
  for (const { read } of sources) for (const path of read) accepted.add(path);
  try {
    const detector = (await defaultOf(root, files.file)) as Detector | undefined;
    if (!detector)
      return {
        ...found,
        problems: ['no default export with a detector (a helper goes in a folder below)'],
      };
    found.problems = checkDetectors([detector], {});
    if (found.problems.length) return found;
    Object.assign(found, { detector, id: detector.id });
    if (!files.casesFile)
      return { ...found, problems: ['no cases: write them in <name>.cases.ts'] };
    const cases = (await defaultOf(root, files.casesFile)) as DetectorCases | undefined;
    return { ...found, ...(cases && { cases }), problems: casesProblems(detector, cases) };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return { ...found, problems: [`does not load: ${text}`] };
  }
}

/** Every detector of the app at `root`. Two with one id are both refused. */
export async function loadDetectors(root: string): Promise<Loaded[]> {
  const files = findDetectors(root);
  needTypeScript(files);
  const accepted = new Set<string>();
  const all = await withResolver(join(root, DETECTORS), accepted, async () => {
    const found: Loaded[] = [];
    const known: Known = new Map();
    for (const one of files) found.push(await loadOne(root, one, { accepted, known }));
    return found;
  });
  return all.map((one) => {
    const twin = one.detector && all.find(({ id, file }) => id === one.id && file !== one.file);
    return twin ? { ...one, problems: [`${twin.file} has the same id`, ...one.problems] } : one;
  });
}
