import { type Candidate, isAbsolute, isStep, pathInUrl, secretName } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';

const byCandidates = new WeakMap<readonly Candidate[], readonly Candidate[]>();

/**
 * True for a request value that could move a file path: it holds `..`, it
 * names a file of secrets, or it is absolute. The path of the request URL is always absolute and is not
 * counted for that alone, or every request would qualify. One segment of it
 * is: `/files/%2Fetc%2Fpasswd` gives a route parameter `/etc/passwd`.
 */
function couldMovePath(candidate: Candidate): boolean {
  const { text } = candidate;
  return moves(text, candidate) || moves(pathInUrl(text) ?? '', candidate);
}

function moves(text: string, candidate: Candidate): boolean {
  if (text.includes('..') || secretName(text)) return true;
  return !isWholePath(candidate) && isAbsolute(text);
}

function isWholePath({ source, original }: Candidate): boolean {
  return source === 'path' && original.startsWith('/');
}

/**
 * Those of `all` that could move a path, worked out once for each list. With
 * a `..` among them, a plain name says which file beside the folder.
 */
export function movingPaths(all: readonly Candidate[]): readonly Candidate[] {
  let values = byCandidates.get(all);
  if (!values) {
    const withNames = all.some(isStep);
    values = all.filter((one) => couldMovePath(one) || (withNames && !isWholePath(one)));
    byCandidates.set(all, values);
  }
  return values;
}

/**
 * The values of the request that could move a file path, computed once per
 * request. `fs` is the busiest module of a server, and almost every request
 * has none: the hook then returns after reading the length of this list.
 */
export function pathValuesOf(context: RequestContext): readonly Candidate[] {
  return movingPaths(candidatesOf(context));
}
