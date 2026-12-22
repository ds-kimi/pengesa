import { execFileSync } from 'node:child_process';

export function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', cwd, maxBuffer: 1e8 });
}

/** Reads the history of the repository, whose root is above the folder of the site. */
export function git(...args: string[]): string {
  return gitIn('..', ...args);
}

/** The released versions, oldest first. None on a copy without tags: the build stops. */
export function versionTags(): string[] {
  const tags = git('tag', '--list', 'v*', '--sort=version:refname').split('\n').filter(Boolean);
  if (!tags.length) throw new Error('No version tag: fetch the whole history, with its tags');
  return tags;
}
