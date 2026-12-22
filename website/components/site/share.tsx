import type { SitePage } from '../../lib/seo/pages.ts';
import { colourOf } from '../../lib/seo/share/colours.ts';
import { chartPicture, coverPicture } from '../../lib/seo/share/drawing.ts';
import { shareSize } from '../../lib/seo/share/size.ts';
import { Drawing } from '../blog/kits/covers/cover.tsx';

/** Pages about an attack show a value in pieces, the others one that held. */
const BROKEN = /^\/(?:$|playground|cve|docs\/rules)/;

function pictureFor({ path, post }: SitePage): string {
  if (post) return coverPicture(<Drawing post={post} />, post.kit);
  return chartPicture(BROKEN.test(path));
}

const column = { display: 'flex', flexDirection: 'column' } as const;
const words = { ...column, flex: 1, justifyContent: 'space-between', padding: '48px 75px 56px' };

/** What a link to a page looks like in a chat or a network. Drawn into a file at build. */
export function SharePicture({ page, logo }: { page: SitePage; logo: string }) {
  const { path, post } = page;
  const title = path === '/' ? 'Stops attacks at the query, inside your Node app' : page.title;
  const colours = { background: colourOf('page', post?.kit), color: colourOf('ink', post?.kit) };
  const size = { fontSize: title.length > 60 ? 60 : 72, lineHeight: 1.08 };
  return (
    <div style={{ ...column, ...colours, ...shareSize }}>
      <img src={pictureFor(page)} width={shareSize.width} height={200} alt="" />
      <div style={words}>
        <div style={size}>{title}</div>
        <img src={logo} width={261} height={56} alt="" />
      </div>
    </div>
  );
}
