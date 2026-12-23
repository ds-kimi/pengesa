// 04-ads. Names and sizes: iab.com/wp-content/uploads/2019/04/IABNewAdPortfolio_LW_FixedSizeSpec.pdf
// for the ones the IAB keeps, support.google.com/google-ads/answer/1722096 for the
// others. Both read on 2026-12-23. `most` is the weight in kB: the IAB's when
// it names one, else the 150 of Google.
import { LINES, SLOGAN } from '../../../copy.mjs';

const INIT = 'npx pengesa init';
const { place } = LINES;

const ADS = [
  { file: 'billboard-970x250', width: 970, height: 250, text: SLOGAN, type: INIT, most: 150 },
  { file: 'large-leaderboard-970x90', width: 970, height: 90, text: SLOGAN, most: 150 },
  { file: 'leaderboard-728x90', width: 728, height: 90, text: SLOGAN, most: 100 },
  { file: 'banner-468x60', width: 468, height: 60, text: SLOGAN, most: 150 },
  { file: 'large-mobile-banner-320x100', width: 320, height: 100, text: SLOGAN, most: 150 },
  { file: 'mobile-banner-320x50', width: 320, height: 50, text: SLOGAN, most: 50 },
  { file: 'mobile-banner-300x50', width: 300, height: 50, text: SLOGAN, most: 50 },
  {
    file: 'large-rectangle-336x280',
    width: 336,
    height: 280,
    text: SLOGAN,
    type: INIT,
    words: 0.78,
    most: 150,
  },
  {
    file: 'medium-rectangle-300x250',
    width: 300,
    height: 250,
    text: SLOGAN,
    type: INIT,
    words: 0.78,
    most: 150,
  },
  { file: 'square-250x250', width: 250, height: 250, text: SLOGAN, most: 150 },
  { file: 'small-square-200x200', width: 200, height: 200, text: SLOGAN, most: 150 },
  { file: 'half-page-300x600', width: 300, height: 600, text: SLOGAN, type: INIT, most: 150 },
  {
    file: 'portrait-300x1050',
    width: 300,
    height: 1050,
    text: place.text,
    type: INIT,
    words: 0.55,
    most: 150,
  },
  { file: 'wide-skyscraper-160x600', width: 160, height: 600, text: SLOGAN, words: 0.6, most: 150 },
  { file: 'skyscraper-120x600', width: 120, height: 600, text: SLOGAN, words: 0.6, most: 150 },
];

export const AD_FORMATS = ADS.map((ad) => ({ draw: 'surface', ...ad, file: `04-ads/${ad.file}` }));
