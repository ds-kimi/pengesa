import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { SharePicture } from '../../../components/site/share.tsx';
import { repository } from '../../../lib/docs/source.ts';
import { sitePages } from '../../../lib/seo/pages.ts';
import { sharePath, shareSize } from '../../../lib/seo/share/size.ts';
import { site } from '../../../lib/site.ts';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return sitePages().map(({ path }) => ({ path: sharePath(path).split('/').slice(2) }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const asked = `/share/${(await params).path.join('/')}`;
  const page = sitePages().find(({ path }) => sharePath(path) === asked);
  if (!page) return new Response('Not found', { status: 404 });
  const [font, logo] = await Promise.all([
    readFile(join(process.cwd(), 'fonts/share.ttf')),
    readFile(join(repository, 'brand/lockup-on-light.svg'), 'base64'),
  ]);
  return new ImageResponse(
    <SharePicture page={page} logo={`data:image/svg+xml;base64,${logo}`} />,
    {
      ...shareSize,
      fonts: [{ name: site.name, data: font, weight: 700 }],
    },
  );
}
