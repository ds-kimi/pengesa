import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The headers written for a build. None for a folder that `pnpm build` did not write. */
export async function readHeaders(out) {
  const text = await readFile(join(out, '../headers.json'), 'utf8').catch(() => '{}');
  return { always: {}, policies: {}, ...JSON.parse(text) };
}
