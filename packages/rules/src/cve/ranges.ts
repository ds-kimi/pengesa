import type { Range, Versions } from './versions.ts';

// First vulnerable and first fixed version of each advisory with a rule, as
// the advisory lists them. The rules choose their shape from these, and
// `pengesa doctor` warns from the same list, so the two cannot disagree.

// https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw
// 11.1.4 to 11.x is affected and has no fixed release. The advisory lists
// releases; the canaries before each of them hold the same code. Those of
// 14.3 came out before the fix, and nothing on that line has it.
export const NEXT_MIDDLEWARE_SUBREQUEST: readonly Range[] = [
  ['11.1.4', '12.3.5'],
  ['13.0.0-canary.0', '13.5.9'],
  ['14.0.0-canary.0', '14.2.25'],
  ['14.3.0-canary.0', '15.2.3'],
];

// https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp
export const NEXT_FLIGHT: readonly Range[] = [
  ['14.3.0-canary.77', '15.0.5'],
  ['15.1.0-canary.0', '15.1.9'],
  ['15.2.0-canary.0', '15.2.6'],
  ['15.3.0-canary.0', '15.3.6'],
  ['15.4.0-canary.0', '15.4.8'],
  ['15.5.0-canary.0', '15.5.7'],
  // Never released: the canary line was fixed on its own, and so was 16.1.
  ['15.6.0-canary.0', '15.6.0-canary.58'],
  ['16.0.0-canary.0', '16.0.7'],
  ['16.1.0-canary.0', '16.1.0-canary.12'],
];

// https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components
export const REACT_FLIGHT: readonly Range[] = [
  ['19.0.0-rc.0', '19.0.1'],
  ['19.1.0-canary.0', '19.1.2'],
  ['19.2.0-canary.0', '19.2.1'],
  // Read in the packages themselves: property paths came to the decoder in the
  // second week of May 2024, and the canaries of 2025-12-03 check who owns them.
  ['19.3.0-canary.0', '19.3.0-canary-7dc903cd-20251203'],
  ['0.0.0-experimental-0-20240507', '0.0.0-experimental-7dc903cd-20251203'],
];

// https://github.com/vercel/next.js/security/advisories/GHSA-ggv3-7p47-pfv8
export const NEXT_REWRITE_SMUGGLING: readonly Range[] = [
  ['9.5.0', '15.5.13'],
  // From the 15.6 canaries on, which have no fixed release of their own.
  ['15.6.0-canary.0', '16.1.7'],
];

export interface Advisory {
  cve: string;
  url: string;
  /** Which installed version the ranges apply to. */
  package: keyof Versions;
  ranges: readonly Range[];
  summary: string;
}

export const ADVISORIES: readonly Advisory[] = [
  {
    cve: 'CVE-2025-29927',
    url: 'https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw',
    package: 'next',
    ranges: NEXT_MIDDLEWARE_SUBREQUEST,
    summary: 'a request header makes Next skip its middleware',
  },
  {
    cve: 'CVE-2025-55182',
    url: 'https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp',
    package: 'next',
    ranges: NEXT_FLIGHT,
    summary: 'remote code execution through a React Server Function reply',
  },
  {
    cve: 'CVE-2025-55182',
    url: 'https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components',
    package: 'reactServerDom',
    ranges: REACT_FLIGHT,
    summary: 'remote code execution through a React Server Function reply',
  },
  {
    cve: 'CVE-2026-29057',
    url: 'https://github.com/vercel/next.js/security/advisories/GHSA-ggv3-7p47-pfv8',
    package: 'next',
    ranges: NEXT_REWRITE_SMUGGLING,
    summary: 'request smuggling through rewrites to an external host',
  },
];
