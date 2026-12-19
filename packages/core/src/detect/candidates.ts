import type { UserValue, ValueSource } from '../request/body/types.ts';
import { transforms } from './transforms.ts';

/** One form of a request value that a sink looks for in its argument. */
export interface Candidate {
  text: string;
  source: ValueSource;
  key: string;
  /** The value as the client sent it. */
  original: string;
}

/** Most candidates kept for one request, whatever the client sends. */
export const MAX_CANDIDATES = 4_000;

/** The segments of a raw path, as values of their own. */
export function pathSegments(rawPath: string): UserValue[] {
  return rawPath
    .split('/')
    .filter((segment) => segment.length > 1)
    .map((segment) => ({ source: 'path', key: '', value: segment }));
}

/**
 * Turns the values of a request into the candidates a sink matches: every
 * transform of every value, without duplicates. The first value to produce a
 * text keeps it.
 */
export function buildCandidates(values: readonly UserValue[]): Candidate[] {
  const seen = new Map<string, Candidate>();
  for (const value of values) {
    for (const text of transforms(value.value)) {
      if (seen.size >= MAX_CANDIDATES) return [...seen.values()];
      if (!seen.has(text)) {
        seen.set(text, { text, source: value.source, key: value.key, original: value.value });
      }
    }
  }
  return [...seen.values()];
}
