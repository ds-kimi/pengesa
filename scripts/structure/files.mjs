// Which files the structure limits apply to, and which limits.
import { execFileSync } from 'node:child_process';

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const EXEMPT = [
  /\.d\.[cm]?ts$/,
  /(?:^|\/)(?:test|tests|__tests__|fixtures|corpus|bench|dist|node_modules)\//,
  // Only the one at the root: the site has code in folders of that name.
  /^docs\//,
  /\.(?:test|spec|bench)\.[cm]?[jt]sx?$/,
  /(?:^|\/)[^/]*\.config\.[cm]?[jt]s$/,
];

/** Tracked and untracked files that git does not ignore. */
export function listSourceFiles(root) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return out.split('\n').filter((file) => SOURCE.test(file) && !EXEMPT.some((re) => re.test(file)));
}

/** Where a framework imposes the folder layout, there is no folder limit. */
export function countsForFolder(file) {
  return !file.startsWith('examples/') && !file.startsWith('website/app/');
}
