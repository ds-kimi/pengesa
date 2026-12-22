import { execFileSync } from 'node:child_process';

function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', cwd: '..', maxBuffer: 1e8 });
}

function idsAt(tag: string): string {
  return git('grep', '-hoE', "'[a-z]+(\\.[a-z0-9-]+)?'", tag, '--', 'packages/*/src/*.ts');
}

let first: Map<string, string> | undefined;

function readTags(): Map<string, string> {
  const found = new Map<string, string>();
  const tags = git('tag', '--list', 'v*', '--sort=version:refname').split('\n').filter(Boolean);
  if (!tags.length) throw new Error('No version tag: fetch the whole history, with its tags');
  for (const tag of tags) {
    for (const quoted of new Set(idsAt(tag).split('\n'))) {
      const id = quoted.slice(1, -1);
      if (!found.has(id)) found.set(id, tag.slice(1));
    }
  }
  return found;
}

/** The first release whose code has this rule id. None when it was not released yet. */
export function sinceVersion(id: string): string | undefined {
  first ??= readTags();
  return first.get(id);
}
