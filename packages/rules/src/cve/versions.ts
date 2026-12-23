import type { Advisory } from './ranges.ts';

/** Versions of the packages a CVE rule depends on, as installed. */
export interface Versions {
  next?: string | undefined;
  /** `react-server-dom-webpack`, `-turbopack` or `-parcel`. */
  reactServerDom?: string | undefined;
}

/** First vulnerable version and first fixed one, as the advisory lists them. */
export type Range = readonly [from: string, fixed: string];

export type Exposure = 'vulnerable' | 'patched' | 'unknown';

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-[a-z]+\.?(\d+)?)?/i;
/** React ends its canaries and experimental versions with the day: `-canary-7dc903cd-20251203`. */
const DAY = /-(\d{8})$/;

/**
 * A version as numbers that compare in release order. A prerelease sorts
 * before its release by a flag; its tag is ignored, so `beta.3` and
 * `canary.3` are equal. The advisories this is used for never mix tags
 * within one range.
 */
function parse(version: string): number[] | undefined {
  const text = version.trim();
  const match = VERSION.exec(text);
  if (!match) return undefined;
  const prerelease = version.includes('-');
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    prerelease ? 0 : 1,
    Number(match[4] ?? DAY.exec(text)?.[1] ?? 0),
  ];
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    const difference = (a[i] as number) - (b[i] as number);
    if (difference) return difference;
  }
  return 0;
}

/**
 * Whether an installed version falls in one of the ranges. `unknown` when
 * the version was not given or cannot be read: a rule then keeps to the
 * shapes that are an attack on any version.
 */
export function exposure(version: string | undefined, ranges: readonly Range[]): Exposure {
  const installed = version === undefined ? undefined : parse(version);
  if (!installed) return 'unknown';
  for (const [from, fixed] of ranges) {
    const low = parse(from);
    const high = parse(fixed);
    if (low && high && compare(installed, low) >= 0 && compare(installed, high) < 0)
      return 'vulnerable';
  }
  return 'patched';
}

/** An advisory the installed version is open to, with the release that fixes it. */
export interface Vulnerability {
  cve: string;
  url: string;
  package: keyof Versions;
  installed: string;
  fixedIn: string;
  summary: string;
}

/**
 * The advisories with a rule in this pack that the installed versions are
 * open to. A version that is unknown is open to nothing here; the caller
 * says it could not be read.
 */
export function vulnerabilities(
  versions: Versions,
  advisories: readonly Advisory[],
): Vulnerability[] {
  const found: Vulnerability[] = [];
  for (const { cve, url, package: name, ranges, summary } of advisories) {
    const installed = versions[name];
    if (installed === undefined || exposure(installed, ranges) !== 'vulnerable') continue;
    const range = ranges.find((r) => exposure(installed, [r]) === 'vulnerable');
    found.push({ cve, url, package: name, installed, fixedIn: range?.[1] ?? '', summary });
  }
  return found;
}
