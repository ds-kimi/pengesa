import type { Rule } from '@pengesa/core';
import { flightReply } from './flight.ts';
import { middlewareSubrequest } from './middleware-subrequest.ts';
import { rewriteSmuggling } from './rewrite-smuggling.ts';
import type { Versions } from './versions.ts';

/**
 * Rules for published Next.js and React vulnerabilities whose exploit has a
 * shape legitimate traffic does not have. Given the installed versions, a
 * rule for a fixed vulnerability is left out. They buy time; the fix is to
 * upgrade.
 */
export function cveRules(versions: Versions = {}): Rule[] {
  return [
    ...middlewareSubrequest(versions),
    ...flightReply(versions),
    ...rewriteSmuggling(versions),
  ];
}

export { type FlightScanner, type FlightScanOptions, flightScanner } from './flight-scan.ts';
export type { Versions } from './versions.ts';
