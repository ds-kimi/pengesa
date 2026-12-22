import { mediaType, type NormalizedRequest, type Rule, type RuleMatch } from '@pengesa/core';
import { flightScanner } from './flight-scan.ts';
import { NEXT_FLIGHT as NEXT, REACT_FLIGHT as REACT } from './ranges.ts';
import { type Exposure, exposure, type Versions } from './versions.ts';

const FORM = 'application/x-www-form-urlencoded';

function exposed(versions: Versions): Exposure {
  const next = exposure(versions.next, NEXT);
  const react = exposure(versions.reactServerDom, REACT);
  if (next === 'vulnerable' || react === 'vulnerable') return 'vulnerable';
  return next === 'patched' || react === 'patched' ? 'patched' : 'unknown';
}

/** The requests React decodes as a reply: a server action call or a posted form. */
function isReply(request: NormalizedRequest): boolean {
  // The type of a real form comes with a boundary, and may come with a charset.
  const type = mediaType(request.contentType);
  return request.headers.has('next-action') || type === 'multipart/form-data' || type === FORM;
}

function check(request: NormalizedRequest, vulnerable: boolean): RuleMatch | undefined {
  const percentEncoded = mediaType(request.contentType) === FORM;
  const texts = [request.body, ...request.bodyOthers];
  if (texts.some((text) => text !== undefined && flightScanner({ percentEncoded }).push(text)))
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
