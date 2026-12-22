import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaShown } from '../../../lib/docs/links/media.ts';
import { repository } from '../../../lib/docs/source.ts';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return mediaShown.map((name) => ({ name }));
}

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return new Response(new Uint8Array(await readFile(join(repository, 'docs/media', name))));
}
