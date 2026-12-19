import type { Rule } from '@pengesa/core';
import { flightReply } from './flight.ts';
import { middlewareSubrequest } from './middleware-subrequest.ts';
import { ADVISORIES } from './ranges.ts';
import { rewriteSmuggling } from './rewrite-smuggling.ts';
import { type Versions, type Vulnerability, vulnerabilities } from './versions.ts';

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

/**
 * The advisories covered by this pack that the installed versions are open
 * to. A rule buys time against each; the fix is the release in `fixedIn`.
 */
export function knownVulnerabilities(versions: Versions): Vulnerability[] {
  return vulnerabilities(versions, ADVISORIES);
}

export { type FlightScanner, type FlightScanOptions, flightScanner } from './flight-scan.ts';
export type { Versions, Vulnerability } from './versions.ts';
