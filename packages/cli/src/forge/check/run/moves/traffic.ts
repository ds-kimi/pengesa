import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { SinkCall } from '@pengesa/core';
import { loadCases, type ReplayCase } from '../../../../replay/load.ts';
import { type Call, callOf } from './calls.ts';
import type { Move } from './moves.ts';

/** Kept out of git with the rest of `.pengesa/`: recorded requests hold what people sent. */
export const TRAFFIC = '.pengesa/forge/traffic';

/** The call of a recorded request, for the kinds whose record says enough. */
function madeBy(sink: SinkCall | undefined): Call | undefined {
  switch (sink?.kind) {
    case 'sql':
    case 'tenant': {
      const { argument: text, dialect = 'postgres' } = sink;
      const values = sink.kind === 'tenant' ? sink.values : undefined;
      return callOf({ kind: 'sql', call: { text, values, dialect } });
    }
    case 'shell':
      return callOf({ kind: 'shell', call: { command: sink.argument } });
    case 'path':
      return callOf({ kind: 'file', call: { path: sink.argument } });
    case 'outbound': {
      const { host, port } = sink.argument;
      return callOf({ kind: 'outbound', call: { host, ...(port !== undefined && { port }) } });
    }
    default:
      return undefined;
  }
}

export interface Recorded {
  cases: ReplayCase[];
  moves: Move[];
}

/**
 * The recorded requests to show the detectors: `path` when one is given,
 * else what is in `.pengesa/forge/traffic/`. Same files as `pengesa replay`.
 */
export function recordedTraffic(root: string, path: string | undefined): Recorded | undefined {
  const from = path === undefined ? join(root, TRAFFIC) : resolve(root, path);
  if (path === undefined && !existsSync(from)) return undefined;
  const cases = loadCases(from);
  const moves = cases.map(({ request, sink, user, tenant }): Move => {
    const made = madeBy(sink);
    return { request, job: false, user, tenant, after: 0, ...(made && { made }) };
  });
  return { cases, moves };
}
