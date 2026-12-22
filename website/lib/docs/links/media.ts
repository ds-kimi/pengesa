import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import { repository } from '../source.ts';

const MEDIA = 'docs/media/';

/** The files of `docs/media/` that the site serves: the ones a page shows, not all of them. */
export const mediaShown = ['demo.mp4'];

/**
 * Where an image of `docs/media/` is on the site. A moving picture is given as its video,
 * which has controls and starts when somebody asks.
 */
export function resolveImage(url: string, alt: string, from: string): string {
  const file = posix.normalize(posix.join(posix.dirname(from), url)).replace(/\.gif$/, '.mp4');
  if (!file.endsWith('.mp4')) throw new Error(`${from} shows ${url}: only recordings are handled`);
  if (!file.startsWith(MEDIA)) throw new Error(`${from} shows ${url}, outside ${MEDIA}`);
  if (!existsSync(join(repository, file))) throw new Error(`${from} shows ${url}: no ${file}`);
  if (!alt) throw new Error(`${from} shows ${url} without a text for who cannot see it`);
  const name = file.slice(MEDIA.length);
  if (!mediaShown.includes(name))
    throw new Error(`${from} shows ${url}: add ${name} to mediaShown`);
  return `/media/${name}`;
}
