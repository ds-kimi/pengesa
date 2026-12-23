import { type Candidate, type NormalizedRequest, sentValues } from '@pengesa/core';

/** The texts of `sentValues`, which are looked for as they are. */
export function undecoded(request: NormalizedRequest, url: string): Candidate[] {
  return sentValues(request, url).map(({ value, ...at }) => ({
    ...at,
    text: value,
    original: value,
  }));
}
