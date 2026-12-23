import { EVERY_PATH } from '../paths.ts';
import type { NormalizedRequest } from '../types.ts';
import { callsIn } from './calls.ts';
import { pathReadings } from './readings.ts';

/** The calls of a tRPC batch, by the path each has when it is sent alone. */
export interface Batch {
  /** Each path once. Empty when the request is no batch. */
  readonly paths: readonly string[];
  /** How many of the calls `matches` holds for. */
  count(matches: (path: string) => boolean): number;
}

const NONE: Batch = { paths: [], count: () => 0 };

/** Different calls that are looked at: each is compared with each pattern. No page has as many procedures. */
const MAX_PATHS = 128;

function readBatch(rawPath: string): Batch {
  const lists: string[][] = [];
  const paths = new Set<string>();
  for (const reading of pathReadings(rawPath)) {
    if (!reading.includes(',')) continue;
    const calls = callsIn(reading);
    for (const path of calls?.flat() ?? []) paths.add(path);
    if (!calls || paths.size > MAX_PATHS)
      return { paths: [EVERY_PATH], count: () => reading.split(',').length };
    lists.push(...calls);
  }
  return {
    paths: [...paths],
    count(matches) {
      const held = new Set([...paths].filter(matches));
      // The lists are the same calls read in several ways, not more calls.
      return Math.max(0, ...lists.map((calls) => calls.filter((path) => held.has(path)).length));
    },
  };
}

/** `batch`, and what `qs` makes one of: `batch[]`, `batch[a]`, `[batch]`. */
const BATCH = /^\[?batch(?:[[\]]|$)/;

const batches = new WeakMap<NormalizedRequest, Batch>();

/**
 * What tRPC runs for `/api/trpc/user.me,auth.login?batch=1`: `user.me` and
 * `auth.login`. Without `batch` a comma is a letter like any other. Its value
 * says nothing: tRPC 11 asks for `1`, tRPC 10 for any text, and an empty one
 * sent twice is a text to it.
 */
export function batchOf(request: NormalizedRequest): Batch {
  if (!/[,%]/.test(request.rawPath)) return NONE;
  let batch = batches.get(request);
  if (!batch) {
    const asked = request.query.some(([key]) => BATCH.test(key));
    batch = asked ? readBatch(request.rawPath) : NONE;
    batches.set(request, batch);
  }
  return batch;
}
