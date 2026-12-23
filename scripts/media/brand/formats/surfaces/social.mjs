// 03-social. `safe` is [left, top, right, bottom], what a platform covers or
// cuts; words stay inside. Without it, 7.5 % of the short side is kept.
import { HEADERS } from './headers.mjs';
import { POSTS } from './posts.mjs';
import { TALL } from './tall.mjs';

/** The circle of a highlight is cut from the middle of a story: the sign takes less than half of it. */
const COVERS = ['about', 'start', 'attacks', 'forge', 'docs', 'code'].map((sign) => ({
  file: `instagram/highlight-${sign}`,
  width: 1080,
  height: 1920,
  draw: 'highlight',
  sign,
}));

export const SOCIAL = [...HEADERS, ...POSTS, ...TALL, ...COVERS].map((format) => ({
  draw: 'surface',
  ...format,
  file: `03-social/${format.file}`,
}));
