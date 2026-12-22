// `pnpm docs:release`: what was marked `next` came with the version in packages/pengesa/package.json.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIST, readFile, root } from './list.ts';

const { version } = JSON.parse(readFile('packages/pengesa/package.json'));
const tag = execFileSync('git', ['tag', '--list', `v${version}`], { cwd: root, encoding: 'utf8' });
if (tag.trim()) throw new Error(`${version} is out already. Run pnpm changeset version first.`);
writeFileSync(
  join(root, LIST),
  readFile(LIST).replaceAll('"since": "next"', `"since": "${version}"`),
);
await import('./sync.ts');
