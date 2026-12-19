import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';
import { exposure, type Range, type Versions } from './versions.ts';

// https://github.com/vercel/next.js/security/advisories/GHSA-ggv3-7p47-pfv8
const RANGES: readonly Range[] = [
  ['9.5.0', '15.5.13'],
  ['16.0.0-beta.0', '16.1.7'],
];

const METHODS = ['DELETE', 'OPTIONS'];

function check(request: NormalizedRequest): RuleMatch | undefined {
  const encoding = request.headers.get('transfer-encoding');
  if (!encoding || !METHODS.includes(request.method)) return undefined;
  if (!/\bchunked\b/i.test(encoding)) return undefined;
  return {
    reason: `${request.method} with a chunked body, which a vulnerable rewrite proxy forwards out of step`,
    source: 'header',
    key: 'transfer-encoding',
    value: encoding,
  };
}

/**
 * CVE-2026-29057: request smuggling through `rewrites` to an external
 * backend. The advisory's own workaround is to refuse chunked `DELETE` and
 * `OPTIONS` requests. Only an application that rewrites to another server is
 * affected, and a chunked `DELETE` is legal HTTP, so this flags and is not
 * meant to be promoted to a blocking rule as it stands.
 */
export function rewriteSmuggling(versions: Versions): Rule[] {
  if (exposure(versions.next, RANGES) === 'patched') return [];
  return [
    {
      id: 'cve.2026-29057',
      level: 'preview',
      phase: 'request',
      description:
        'A chunked DELETE or OPTIONS request, the shape of rewrite smuggling (CVE-2026-29057).',
      check,
    },
  ];
}
