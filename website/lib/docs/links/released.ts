import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { site } from '../../site.ts';
import { repository } from '../source.ts';

const { version } = JSON.parse(
  readFileSync(join(repository, 'packages/pengesa/package.json'), 'utf8'),
) as { version: string };
const tag = `v${version}`;

function listReleased(): Set<string> {
  const options = { cwd: repository, encoding: 'utf8', maxBuffer: 1e8 } as const;
  return new Set(
    execFileSync('git', ['ls-tree', '-r', '-t', '--name-only', tag], options).split('\n'),
  );
}

let released: Set<string> | undefined;

/**
 * Code is shown as it was in the release that people install. A file made since then only
 * exists on `main`, and a document is always linked in its newest text, like the pages here.
 */
export function onGitHub(path: string): string {
  if (!existsSync(join(repository, path))) throw new Error(`${path} does not exist`);
  released ??= listReleased();
  const ref = !path.endsWith('.md') && released.has(path) ? tag : 'main';
  return `${site.repository}/${path.includes('.') ? 'blob' : 'tree'}/${ref}/${path}`;
}
