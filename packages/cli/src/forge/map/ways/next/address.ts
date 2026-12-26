import { joinPath } from '../way.ts';

const APP = /^(?:src\/)?app\/(?:(.*)\/)?([^/]+)\.[jt]sx?$/;
const OLD = /^(?:src\/)?pages\/(.+)\.[jt]sx?$/;

/** Files of `app/` that answer an address of their own, public even where the page next to them is not. */
const METADATA: Readonly<Record<string, string>> = {
  sitemap: 'sitemap.xml',
  robots: 'robots.txt',
  manifest: 'manifest.webmanifest',
  icon: 'icon',
  'apple-icon': 'apple-icon',
  'opengraph-image': 'opengraph-image',
  'twitter-image': 'twitter-image',
};

/** What the file `name` answers. There may be more than one image: `icon1`, `icon2`. */
function metadata(name: string): string | undefined {
  if (/^(?:icon|apple-icon|(?:opengraph|twitter)-image)\d$/.test(name)) return name;
  return Object.hasOwn(METADATA, name) ? METADATA[name] : undefined;
}

/** `(shop)/[id]/@modal/[...rest]` as the address it answers: `/:id/*`. */
function address(folders: string): string {
  const parts = folders.split('/').filter((part) => !/^(?:\([^.)][^)]*\)|@.*)$/.test(part));
  const named = parts.map((part) =>
    part
      .replace(/^(?:\(\.{1,3}\))+/, '')
      .replace(/^\[{1,2}\.\.\..+\]{1,2}$/, '*')
      .replace(/^\[(.+)\]$/, ':$1')
      .replace(/^%5F/i, '_'),
  );
  return joinPath(...named);
}

/** What a file answers by its name, and the exports that hold the code. */
export interface Answers {
  kind: 'route' | 'api' | 'page' | 'old page';
  path: string;
  names: string[];
}

/** What Next.js makes of the file at `path`, from the root of the app; undefined when nothing. */
export function answers(path: string): Answers | undefined {
  const [, folders = '', name = ''] = APP.exec(path) ?? [];
  // A folder that starts with `_` is private: nothing under it has an address.
  if (name && !/(?:^|\/)_/.test(folders)) {
    if (name === 'route') return { kind: 'route', path: address(folders), names: [] };
    const names = ['default', 'generateMetadata'];
    if (name === 'page') return { kind: 'page', path: address(folders), names };
    const file = metadata(name);
    return file ? { kind: 'page', path: joinPath(address(folders), file), names } : undefined;
  }
  const old = OLD.exec(path)?.[1]?.replace(/(?:^|\/)index$/, '');
  if (old === undefined) return undefined;
  if (/^api(?:\/|$)/.test(old)) return { kind: 'api', path: address(old), names: ['default'] };
  return { kind: 'old page', path: address(old), names: ['getServerSideProps', 'getStaticProps'] };
}
