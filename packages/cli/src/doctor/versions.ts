import { knownVulnerabilities, type Versions } from '@pengesa/rules';
import type { Line } from '../output.ts';
import type { Project } from '../project/detect.ts';
import { declares, installedVersion, readManifest } from '../project/manifest.ts';

const SERVER_DOM = [
  'react-server-dom-webpack',
  'react-server-dom-turbopack',
  'react-server-dom-parcel',
];

/** Next 15 and 16 are what pengesa is tested on. */
const SUPPORTED_NEXT = [15, 16];

/**
 * Installed versions the CVE rules look at, read from `node_modules`. A copy
 * of next pulled in by some other package is not the app's server.
 */
export function installedVersions(root: string): Versions {
  const serverDom = SERVER_DOM.map((name) => installedVersion(root, name)).find(Boolean);
  const isNext = declares(readManifest(root) ?? {}, 'next');
  return { next: isNext ? installedVersion(root, 'next') : undefined, reactServerDom: serverDom };
}

function supportLine(next: string): Line | undefined {
  const major = Number(next.split('.')[0]);
  if (SUPPORTED_NEXT.includes(major)) return undefined;
  return { level: 'warn', text: `next ${next} is not a version pengesa supports (15 and 16).` };
}

/**
 * Installed framework against the advisories pengesa has a rule for. A
 * rule only buys time, so a hit is a warning that says which release to
 * move to. Advisories without a rule are not tracked here: `npm audit`
 * covers them.
 */
export function versionLines(project: Project): Line[] {
  const versions = installedVersions(project.root);
  if (project.framework === 'next' && !versions.next)
    return [
      { level: 'warn', text: 'next is declared but not installed: install dependencies first.' },
    ];
  const found = knownVulnerabilities(versions);
  const lines: Line[] = found.map((v) => ({
    level: 'warn',
    text: `${v.package} ${v.installed} is open to ${v.cve}: ${v.summary}.\nUpgrade to ${v.fixedIn} or later. ${v.url}`,
  }));
  const support = versions.next ? supportLine(versions.next) : undefined;
  if (support) lines.push(support);
  if (versions.next && !found.length)
    lines.push({
      level: 'ok',
      text: `next ${versions.next}: outside the advisories pengesa has rules for. npm audit covers the rest.`,
    });
  return lines;
}
