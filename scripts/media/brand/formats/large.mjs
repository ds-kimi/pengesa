// 05-slides, 06-pictures and 07-wallpapers.
import { LINES, SLOGAN } from '../../copy.mjs';

const HD = { width: 1920, height: 1080, draw: 'slide' };

/** What docs/press.md says the sink layer does, in the order of its list. */
const POINTS = [
  ['query', 'The value closes a quoted string'],
  ['command', 'The value adds a shell operator'],
  ['file', 'The value walks out of the folder with ../'],
  ['connection', 'The value resolves to a private address'],
];

const SLIDES = [
  { ...HD, file: '05-slides/title', text: SLOGAN },
  { ...HD, file: '05-slides/title-empty' },
  {
    ...HD,
    file: '05-slides/content-example',
    layout: 'content',
    theme: 'paper',
    text: 'What makes a call dangerous',
    points: POINTS,
  },
  { ...HD, file: '05-slides/content-empty-light', layout: 'content', theme: 'paper' },
  { ...HD, file: '05-slides/content-empty-dark', layout: 'content' },
  { ...HD, file: '05-slides/closing', text: LINES.start.text, type: 'npx pengesa init' },
];

const UHD = { width: 3840, height: 2160 };

const PICTURES = ['kilim', 'rug', 'loom', 'breaks', 'query', 'gates', 'threshold', 'horizon'].map(
  (draw) => ({ ...UHD, draw, file: `06-pictures/${draw}` }),
);

// iPhone 16 Pro Max: support.apple.com/en-us/121032, read 2026-12-23. The tall
// Android size is the 20:9 of most phones; each phone cuts what it has not.
const SCREENS = {
  'desktop-4k': UHD,
  'desktop-5k': { width: 5120, height: 2880 },
  iphone: { width: 1320, height: 2868 },
  android: { width: 1440, height: 3200 },
};

const WALLPAPERS = Object.entries(SCREENS).flatMap(([screen, size]) => [
  { ...size, file: `07-wallpapers/horizon-${screen}`, draw: 'horizon' },
  { ...size, file: `07-wallpapers/weave-${screen}`, draw: 'wallpaper' },
]);

export const LARGE = [...SLIDES, ...PICTURES, ...WALLPAPERS];
