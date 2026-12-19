// The two frame shapes: 16:9 for the README and the GIF, 9:16 for reels.
// Sizes are chosen for reading on a phone: the GIF is shown about 800 px
// wide, so 1280 px text is scaled by 0.62 and terminal text stays near 13 px.

export const LAYOUTS = {
  wide: {
    width: 1280,
    height: 720,
    pad: 36,
    caption: 34,
    mono: 26,
    log: 18,
    dashboard: { width: 880, height: 430, scale: 2 },
  },
  tall: {
    width: 1080,
    height: 1920,
    pad: 56,
    caption: 54,
    mono: 31,
    log: 24,
    dashboard: { width: 560, height: 1200, scale: 2 },
  },
};
