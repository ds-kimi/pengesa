import { git, versionTags } from '../history/git.ts';

function idsAt(tag: string): string {
  return git('grep', '-hoE', "'[a-z]+(\\.[a-z0-9-]+)?'", tag, '--', 'packages/*/src/*.ts');
}

let first: Map<string, string> | undefined;

function readTags(): Map<string, string> {
  const found = new Map<string, string>();
  for (const tag of versionTags()) {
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
