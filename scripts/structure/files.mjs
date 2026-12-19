// Which files the structure limits apply to, and which limits.
import { execFileSync } from 'node:child_process';

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const EXEMPT = [
  /\.d\.[cm]?ts$/,
  /(?:^|\/)(?:test|tests|__tests__|fixtures|corpus|bench|dist|docs|node_modules)\//,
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

/** Inside `examples/`, a framework imposes the folder layout: no folder limit. */
export function countsForFolder(file) {
  return !file.startsWith('examples/');
}
