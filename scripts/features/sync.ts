// `pnpm docs:sync`: writes the marked parts of the README and of llms.txt again.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readFile, root } from './list.ts';
import { PAGES, synced } from './marks/pages.ts';

for (const page of Object.keys(PAGES)) {
  const text = synced(page, readFile);
  if (text === readFile(page)) continue;
  writeFileSync(join(root, page), text);
  console.log(`wrote ${page}`);
}
