// Square and tall pictures. Zones were read on 2026-12-23, at the address
// beside each.
import { LINES, SLOGAN } from '../../../copy.mjs';

const { forge, how, name, place, start } = LINES;
const INIT = 'npx pengesa init';
const FORGE = 'npx pengesa forge map';

const SQUARE = { width: 1080, height: 1080 };
// The grid of a profile cuts 4:5 to 3:4: 34 px on each side (oktopost.com/blog/instagram-grid-size-guide).
const PORTRAIT = { width: 1080, height: 1350, safe: [100, 90, 100, 90] };
// facebook.com/business/ads-guide/update/image/instagram-story: 14 % above, 35 % below, 6 % beside.
const STORY = { width: 1080, height: 1920, safe: [90, 280, 90, 680], words: 0.65 };
// ads.tiktok.com/help/article/video-ads-specifications gives the zones as pictures; as numbers at
// socialync.io/tools/safe-zones/tiktok: 240 above, 660 below, 120 beside, and buttons on the right.
const TIKTOK = { width: 1080, height: 1920, safe: [120, 250, 310, 680], words: 0.65 };

export const TALL = [
  { ...SQUARE, file: 'instagram/square-slogan', text: SLOGAN, type: INIT },
  { ...SQUARE, file: 'instagram/square-how', text: how.text, art: 'value', theme: 'paper' },
  { ...SQUARE, file: 'instagram/square-start', text: start.text, type: INIT, theme: 'paper' },
  { ...PORTRAIT, file: 'instagram/portrait-name', text: name.text },
  { ...PORTRAIT, file: 'instagram/portrait-how', text: how.text, art: 'value' },
  { ...PORTRAIT, file: 'instagram/portrait-place', text: place.text, type: INIT, theme: 'paper' },
  { ...STORY, file: 'instagram/story-slogan', text: SLOGAN, type: INIT },
  { ...STORY, file: 'instagram/story-how', text: how.text, art: 'value', theme: 'paper' },
  { ...STORY, file: 'instagram/story-forge', text: forge.text, type: FORGE },
  { ...TIKTOK, file: 'tiktok/cover-slogan', text: SLOGAN },
  { ...TIKTOK, file: 'tiktok/cover-how', text: how.text, art: 'value' },
];
