// The speed budget of the site, on a mobile profile. A limit that proves impossible is
// discussed and its reason written down; it is not raised to get to green.
export const RUNS = 3;

export const PAGES = ['/', '/playground', '/docs/guides/forge'];

export const SCORES = { performance: 98, accessibility: 100, 'best-practices': 100, seo: 100 };

export const METRICS = {
  'largest-contentful-paint': { label: 'LCP', max: 1500, unit: 'ms' },
  'cumulative-layout-shift': { label: 'CLS', max: 0.01, unit: '' },
  'total-blocking-time': { label: 'TBT', max: 100, unit: 'ms' },
};

/** Above an empty page of the same Next version, whose weight is in `baseline.json`. */
export const HOME_SCRIPT_BYTES = 30 * 1024;

export const FONT_FILES = 3;
