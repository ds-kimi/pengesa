import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';
import { exposure, type Range, type Versions } from './versions.ts';

// https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw
// 11.1.4 to 11.x is affected and has no fixed release.
const RANGES: readonly Range[] = [
  ['11.1.4', '12.3.5'],
  ['13.0.0', '13.5.9'],
  ['14.0.0', '14.2.25'],
  ['15.0.0', '15.2.3'],
];

const HEADER = 'x-middleware-subrequest';

/**
 * Next counts how often the middleware's own name appears in the header and
 * skips the middleware at this depth (`MAX_RECURSION_DEPTH` in
 * `next/src/server/web/sandbox/sandbox.ts`). A request that arrives with the
 * count already there has no other purpose.
 */
const SKIP_DEPTH = 5;

function deepest(value: string): number {
  const counts = new Map<string, number>();
  let most = 0;
  for (const name of value.split(':')) {
    const count = (counts.get(name.trim()) ?? 0) + 1;
    counts.set(name.trim(), count);
    if (count > most) most = count;
  }
  return most;
}

function check(request: NormalizedRequest, beforeDepthCount: boolean): RuleMatch | undefined {
  const value = request.headers.get(HEADER);
  if (value === undefined) return undefined;
  if (deepest(value) >= SKIP_DEPTH)
    return {
      reason: `${HEADER} arrives at the depth where Next skips middleware`,
      source: 'header',
      key: HEADER,
      value,
    };
  if (!beforeDepthCount) return undefined;
  return {
    reason: `${HEADER} from the network: on Next 13 and older, naming the middleware once skips it`,
    source: 'header',
    key: HEADER,
    value,
  };
}

/**
 * CVE-2025-29927: a request that carries `x-middleware-subrequest` makes a
 * vulnerable Next skip its middleware. Next sets the header itself when
 * middleware fetches its own origin, so a single level is legitimate on the
 * versions that count depth; before 14 there is no count and any value that
 * names the middleware is enough, so there the header is reported as soon as
 * it is seen. No rule on a version that is known to be fixed.
 */
export function middlewareSubrequest(versions: Versions): Rule[] {
  const state = exposure(versions.next, RANGES);
  if (state === 'patched') return [];
  const major = Number.parseInt(versions.next ?? '', 10);
  const beforeDepthCount = state === 'vulnerable' && major < 14;
  return [
    {
      id: 'cve.2025-29927',
      level: 'preview',
      phase: 'request',
      description: 'A request that tells Next.js to skip its middleware (CVE-2025-29927).',
      check: (request) => check(request, beforeDepthCount),
    },
  ];
}
