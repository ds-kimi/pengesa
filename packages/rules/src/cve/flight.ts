import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';
import { flightScanner } from './flight-scan.ts';
import { type Exposure, exposure, type Range, type Versions } from './versions.ts';

// https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp
const NEXT: readonly Range[] = [
  ['14.3.0-canary.77', '15.0.5'],
  ['15.1.0-canary.0', '15.1.9'],
  ['15.2.0-canary.0', '15.2.6'],
  ['15.3.0-canary.0', '15.3.6'],
  ['15.4.0-canary.0', '15.4.8'],
  ['15.5.0-canary.0', '15.5.7'],
  ['16.0.0-canary.0', '16.0.7'],
];

// https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components
const REACT: readonly Range[] = [
  ['19.0.0', '19.0.1'],
  ['19.1.0', '19.1.2'],
  ['19.2.0', '19.2.1'],
];

const FORM = 'application/x-www-form-urlencoded';

function exposed(versions: Versions): Exposure {
  const next = exposure(versions.next, NEXT);
  const react = exposure(versions.reactServerDom, REACT);
  if (next === 'vulnerable' || react === 'vulnerable') return 'vulnerable';
  return next === 'patched' || react === 'patched' ? 'patched' : 'unknown';
}

/** The requests React decodes as a reply: a server action call or a posted form. */
function isReply(request: NormalizedRequest): boolean {
  return (
    request.headers.has('next-action') ||
    request.contentType === 'multipart/form-data' ||
    request.contentType === FORM
  );
}

function check(request: NormalizedRequest, vulnerable: boolean): RuleMatch | undefined {
  const scanner = flightScanner({ percentEncoded: request.contentType === FORM });
  if (request.body !== undefined && scanner.push(request.body))
    return {
      reason: 'a Flight reference that walks through __proto__, constructor or prototype',
      source: 'body',
    };
  // D1: past the cap nothing was looked at, and on a vulnerable version
  // padding the body is the known way around an inspection limit.
  if (vulnerable && request.bodyTruncated && isReply(request))
    return {
      reason: 'a reply larger than the inspection limit on a version open to CVE-2025-55182',
      source: 'body',
    };
  return undefined;
}

/**
 * CVE-2025-55182: remote code execution in the decoder of React Server
 * Function replies. The shape is reported on every version that is not known
 * to be fixed. A reply too large to inspect is reported only when the
 * installed version is known to be vulnerable; an adapter that can see the
 * whole body should feed it to `flightScanner` and never reach that case.
 */
export function flightReply(versions: Versions): Rule[] {
  const state = exposed(versions);
  if (state === 'patched') return [];
  return [
    {
      id: 'cve.2025-55182',
      level: 'preview',
      phase: 'body',
      description: 'A React Server Function reply built to run code (CVE-2025-55182).',
      check: (request) => check(request, state === 'vulnerable'),
    },
  ];
}
