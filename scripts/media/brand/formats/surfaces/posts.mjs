// Pictures that go with a link or a text. Sizes were read on 2026-12-23, at
// the address beside each.
import { LINES, SLOGAN } from '../../../copy.mjs';

const { forge, how, start } = LINES;
const INIT = 'npx pengesa init';
const FORGE = 'npx pengesa forge map';

export const POSTS = [
  // docs.github.com, "Customizing your repository's social media preview": 1280x640, under 1 MB.
  {
    file: 'github/social-preview',
    most: 1000,
    width: 1280,
    height: 640,
    text: SLOGAN,
    type: INIT,
    art: 'wall',
  },
  // developers.facebook.com/docs/sharing/webmasters/images: 1200x630, the size other sites follow.
  { file: 'open-graph/slogan', width: 1200, height: 630, text: SLOGAN, art: 'wall' },
  {
    file: 'open-graph/how',
    width: 1200,
    height: 630,
    text: how.text,
    art: 'value',
    theme: 'paper',
  },
  { file: 'x/post-slogan', width: 1600, height: 900, text: SLOGAN, type: INIT },
  { file: 'x/post-how', width: 1600, height: 900, text: how.text, art: 'value' },
  { file: 'x/post-forge', width: 1600, height: 900, text: forge.text, type: FORGE, theme: 'paper' },
  // linkedin.com/help/linkedin/answer/a563309: 1200x627 beside a link.
  { file: 'linkedin/post-slogan', width: 1200, height: 627, text: SLOGAN, type: INIT },
  {
    file: 'linkedin/post-how',
    width: 1200,
    height: 627,
    text: how.text,
    art: 'value',
    theme: 'paper',
  },
  {
    file: 'linkedin/post-start',
    width: 1200,
    height: 627,
    text: start.text,
    type: INIT,
    art: 'wall',
  },
  // support.google.com/youtube/answer/72431: 3840x2160. The length of the video covers the lower right corner.
  {
    file: 'youtube/thumbnail-slogan',
    width: 3840,
    height: 2160,
    text: SLOGAN,
    art: 'wall',
  },
  {
    file: 'youtube/thumbnail-how',
    width: 3840,
    height: 2160,
    safe: [162, 162, 700, 162],
    text: how.text,
    art: 'value',
    large: 1.2,
  },
];
