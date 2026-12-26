import type { Candidate } from '../../candidates.ts';
import { withoutDrive } from '../reading/drive.ts';
import { escapedTail, segmentsOf } from '../segments.ts';

/** True for `..`, `../` and `./..`: one step up and nothing else. */
export function isStep({ text }: Candidate): boolean {
  return text.length < 8 && text.includes('..') && escapedTail(text)?.length === 0;
}

/** True when `text` is what `path` ends with, on a segment boundary. */
function endsWith(path: readonly string[], text: string): boolean {
  const names = segmentsOf(text).filter((name) => name !== '' && name !== '.');
  if (!names.length || names.includes('..')) return false;
  const from = path.length - names.length;
  return from >= 0 && names.every((name, i) => path[from + i] === name);
}

/**
 * The value that names a file beside its folder: `..` and `report.pdf` in
 * `join(base, folder, file)`. One `..` is too common to say anything alone,
 * and `join` leaves no trace of it; with the name of the file it is the
 * client's way to it. The address of a page often has the name of its
 * template, so a name from the address counts with a `..` from there only.
 */
export function besideFolder(
  path: string,
  candidates: readonly Candidate[],
): Candidate | undefined {
  const steps = candidates.filter(isStep);
  if (!steps.length) return undefined;
  const segments = segmentsOf(path).filter((segment) => segment !== '');
  if (segments.includes('..')) return undefined;
  const inPath = steps.some(({ source }) => source === 'path' || source === 'param');
  return candidates.find(
    ({ source, text }) =>
      source !== 'header' &&
      (source !== 'path' || inPath) &&
      (endsWith(segments, text) || endsWith(segments, withoutDrive(text))),
  );
}
