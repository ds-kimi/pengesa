import { EVERY_PATH } from '../paths.ts';
import type { NormalizedRequest } from '../types.ts';
import { type Batch, batchOf } from './batch.ts';
import { lastCall } from './calls.ts';
import { pathReadings } from './readings.ts';

const guarded = new WeakMap<NormalizedRequest, Batch>();

/**
 * Every call that may run for a request, for what guards a path. One that is
 * no batch may run its last name: `/api/trpc/x/auth.login` is `auth.login`.
 * An `allow` entry goes by `batchOf`: this second reading is a guess, and
 * would close `/docs/trpc/guides/*`.
 */
export function callsOf(request: NormalizedRequest): Batch {
  const batch = batchOf(request);
  if (batch.paths.length || !/trpc|%/i.test(request.rawPath)) return batch;
  let calls = guarded.get(request);
  if (!calls) {
    const found = pathReadings(request.rawPath).map((path) =>
      /trpc/i.test(path) ? lastCall(path) : [],
    );
    const paths = found.includes(undefined) ? [EVERY_PATH] : [...new Set(found.flat() as string[])];
    calls = { paths, count: (matches) => Number(paths.some(matches)) };
    guarded.set(request, calls);
  }
  return calls;
}
