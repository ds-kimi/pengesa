import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const folder = join(process.cwd(), '..', 'brand');

/** A file of `brand/`, written into the export as it is: the site keeps no copy. */
export async function brandFile(name: string, type: string): Promise<Response> {
  const body = await readFile(join(folder, name));
  return new Response(new Uint8Array(body), { headers: { 'content-type': type } });
}
