import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { imagesOf } from '../../../lib/blog/media/files.ts';
import { shownPosts } from '../../../lib/blog/posts.ts';
import { mediaShown } from '../../../lib/docs/links/media.ts';
import { repository } from '../../../lib/docs/source.ts';

export const dynamic = 'force-static';
export const dynamicParams = false;

function served() {
  const media = mediaShown.map((name) => ({
    path: [name],
    file: join(repository, 'docs/media', name),
  }));
  return [...media, ...imagesOf(shownPosts())];
}

export function generateStaticParams() {
  return served().map(({ path }) => ({ path }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const asked = (await params).path.join('/');
  const found = served().find(({ path }) => path.join('/') === asked);
  if (!found) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(await readFile(found.file)));
}
