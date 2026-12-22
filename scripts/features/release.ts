// `pnpm docs:release`: what was marked `next` came with the version in packages/pengesa/package.json.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIST, readFile, root } from './list.ts';

const { version } = JSON.parse(readFile('packages/pengesa/package.json'));
const tag = execFileSync('git', ['tag', '--list', `v${version}`], { cwd: root, encoding: 'utf8' });
if (tag.trim()) throw new Error(`${version} is out already. Run pnpm changeset version first.`);
const released = readFile(LIST)
  .replaceAll('"since": "next"', `"since": "${version}"`)
  // The parts that a released feature was waiting for. An entry never starts with them.
  .replace(/,\s*"next": \[[^\]]*\]/g, '');
writeFileSync(join(root, LIST), released);
await import('./sync.ts');
