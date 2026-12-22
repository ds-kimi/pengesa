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
 *
 * Every value is added as it was sent before any transform is, so that a
 * request padded with thousands of fields cannot push the untouched form of
 * a value past the cap; only transformed forms can be lost to it.
 */
export function buildCandidates(values: readonly UserValue[]): Candidate[] {
  const seen = new Map<string, Candidate>();
  const add = (text: string, { source, key, value }: UserValue) => {
    if (!text || seen.has(text) || seen.size >= MAX_CANDIDATES) return;
    seen.set(text, { text, source, key, original: value });
  };
  // Names after values: a query, cookies and a body full of fields hold 3,000 values, which
  // fit, and as many names, which do not.
  for (const value of values) if (!value.isKey) add(value.value, value);
  for (const value of values) if (value.isKey) add(value.value, value);
  for (const value of values) {
    if (seen.size >= MAX_CANDIDATES) break;
    for (const text of transforms(value.value)) {
      if (seen.size >= MAX_CANDIDATES) break;
      add(text, value);
    }
  }
  return [...seen.values()];
}
