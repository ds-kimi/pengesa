import { percentDecodeDeep } from '../decode/percent.ts';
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

/** Past this many candidates, values are no longer looked for transformed. */
export const MAX_CANDIDATES = 4_000;
/**
 * Most values looked for as they were sent. 16 kB of query and cookies hold
 * some 4,000 different ones, and each reading of the body 1,000.
 */
export const MAX_SENT = 8_000;

/**
 * The segments of a raw path, as values of their own, and the rest of the path
 * from the first one that holds `..`. A route `/api/files/*` hands the
 * application `..%2f..%2fa/b/c`, which climbs, while the whole path does not:
 * the names in front of it take the steps.
 */
export function pathSegments(rawPath: string): UserValue[] {
  const segments = rawPath.split('/');
  const climb = segments.findIndex((segment) => percentDecodeDeep(segment).includes('..'));
  const texts = segments.filter((segment) => segment.length > 1);
  if (climb >= 0 && climb < segments.length - 1) texts.push(segments.slice(climb).join('/'));
  return texts.map((value) => ({ source: 'path', key: '', value }));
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
    if (!text || seen.has(text) || seen.size >= MAX_SENT) return;
    seen.set(text, { text, source, key, original: value });
  };
  // Names after values: whatever is left out is a name first.
  for (const value of values) if (!value.isKey) add(value.value, value);
  for (const value of values) if (value.isKey) add(value.value, value);
  // Once for each text: the same field can come thousands of times.
  for (const { source, key, original } of [...seen.values()]) {
    if (seen.size >= MAX_CANDIDATES) break;
    for (const text of transforms(original)) {
      if (seen.size >= MAX_CANDIDATES) break;
      add(text, { source, key, value: original });
    }
  }
  return [...seen.values()];
}
