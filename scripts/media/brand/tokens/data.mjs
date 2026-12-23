// The one place for what the brand is made of. `brand/tokens.json` and
// `brand/tokens.css` are written from it, every image is drawn with it, and
// tests/brand.test.ts holds the colours marked `site` to the ones of
// website/styles/tokens.css: [custom property, 'light' or 'dark'].

export const COLOURS = {
  red: {
    hex: '#C8161D',
    use: 'The mark. Elsewhere only for what broke out or was refused',
    site: ['breach', 'light'],
  },
  ink: { hex: '#141414', use: 'Text on light, dark ground of the logo', site: ['ink', 'light'] },
  paper: { hex: '#FAFAF7', use: 'Light ground, text on dark', site: ['page', 'light'] },
  chart: { hex: '#ECEDEB', use: 'A second light ground, behind a grid', site: ['chart', 'light'] },
  chartLine: { hex: '#DFE0DD', use: 'Lines of that grid', site: ['chart-line', 'light'] },
  muted: { hex: '#54565E', use: 'Text on light that can be skipped', site: ['muted', 'light'] },
  thread: { hex: '#2B3F73', use: 'A value that stayed one piece', site: ['thread', 'light'] },
  threadTint: { hex: '#DFE5F3', use: 'Ground behind it', site: ['thread-tint', 'light'] },
  breachTint: { hex: '#F9DEDC', use: 'Ground behind a refusal', site: ['breach-tint', 'light'] },
  weld: { hex: '#F0C45C', use: 'Careful, on dark', site: ['weld-text', 'dark'] },
  night: { hex: '#14182A', use: 'Dark ground of large pictures', site: ['page', 'dark'] },
  nightDeep: { hex: '#0C101D', use: 'A second dark ground', site: ['chart', 'dark'] },
  nightLine: { hex: '#2C3450', use: 'Lines on night', site: ['rule', 'dark'] },
  nightMuted: { hex: '#B2B8CB', use: 'Text on night that can be skipped', site: ['muted', 'dark'] },
  threadNight: { hex: '#BCC9EC', use: 'A value in one piece, on night', site: ['thread', 'dark'] },
  breachNight: { hex: '#FF9A93', use: 'Red text on night', site: ['breach-text', 'dark'] },
};

export const TYPE = {
  display: {
    family: 'Space Grotesk',
    weights: [400, 700],
    use: 'The name, and words in images',
    lineHeight: 1.05,
    tracking: '-0.015em',
  },
  code: {
    family: 'JetBrains Mono',
    weights: [400, 700],
    use: 'Queries, commands and values in images and videos',
    lineHeight: 1.45,
    tracking: '0',
  },
  site: {
    family: 'Atkinson Hyperlegible Next',
    weights: [400, 700],
    use: 'Everything that is read on the site; never in the logo',
    lineHeight: 1.5,
    tracking: '0',
  },
};

/** In units of the mark, which is 64 wide. `clear` is free space on every side of a logo. */
export const GRID = { mark: 64, step: 8, gate: 8, clear: 16 };

/** Corners are cut in two steps, never rounded. The step is this part of the short side. */
export const STEPPED_EDGE = { steps: 2, step: 0.04 };

/** Below these widths the steps of the mark, or the words, are lost. */
export const SMALLEST = {
  mark: { px: 16, mm: 5 },
  wordmark: { px: 56, mm: 14 },
  horizontal: { px: 80, mm: 20 },
  stacked: { px: 64, mm: 16 },
  slogan: { px: 240, mm: 50 },
};

export const SPACE = [8, 16, 24, 32, 48, 64, 96, 128];

/** `quick` is the one of the site. The others are for videos: things arrive, sit, leave. */
export const MOTION = {
  quick: { ms: 140, curve: 'ease-out', use: 'An answer to an action' },
  enter: { ms: 420, curve: 'cubic-bezier(0.16, 1, 0.3, 1)', use: 'Something arrives' },
  leave: { ms: 240, curve: 'cubic-bezier(0.7, 0, 0.84, 0)', use: 'Something goes' },
  weave: { ms: 640, curve: 'steps(8, end)', use: 'A pattern is built, one row at a time' },
  shut: { ms: 180, curve: 'cubic-bezier(0.7, 0, 1, 1)', use: 'The gate closes, with no bounce' },
  hold: { ms: 1800, curve: 'linear', use: 'The least time a line of text stays' },
};
