import { type Candidate, isAbsolute, isStep, onDrive, pathInUrl, secretName } from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';

const byCandidates = new WeakMap<readonly Candidate[], readonly Candidate[]>();

/**
 * True for a request value that could move a file path: it holds `..`, it
 * names a file of secrets or of a drive (`C:key`), or it is absolute. The path of the request URL is always absolute and is not
 * counted for that alone, or every request would qualify. One segment of it
 * is: `/files/%2Fetc%2Fpasswd` gives a route parameter `/etc/passwd`.
 */
function couldMovePath(candidate: Candidate): boolean {
  const { text } = candidate;
  return moves(text, candidate) || moves(pathInUrl(text) ?? '', candidate);
}

function moves(text: string, candidate: Candidate): boolean {
  if (text.includes('..') || secretName(text) || onDrive(text)) return true;
  return !isWholePath(candidate) && isAbsolute(text);
}

function isWholePath({ source, original }: Candidate): boolean {
  return source === 'path' && original.startsWith('/');
}

/**
 * True for a whole path that a model gave to a tool: `/home/ann/app` is how a
 * tool is told which folder to look in, where a visitor has no business
 * naming one. A value of the request the tool is called in is not one.
 */
function isGiven({ given }: RequestContext, { source, original, text }: Candidate): boolean {
  if (!given || source !== 'stored' || !given.has(original)) return false;
  return isAbsolute(text) && !text.includes('..') && !secretName(text);
}

/**
 * Those of `all`, the values of `context`, that could move a path, worked out
 * once for each list: `fs` is the busiest module of a server, and almost every
 * request has none. With a `..` among them, a plain name says which file beside
 * the folder.
 */
export function movingPaths(
  context: RequestContext,
  all: readonly Candidate[],
): readonly Candidate[] {
  let values = byCandidates.get(all);
  if (!values) {
    const withNames = all.some(isStep);
    values = all.filter(
      (one) => !isGiven(context, one) && (couldMovePath(one) || (withNames && !isWholePath(one))),
    );
    byCandidates.set(all, values);
  }
  return values;
}
