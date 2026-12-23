// The two grounds words may stand on. tests/brand.test.ts measures each pair.
import { HEX } from '../drawing/colours.mjs';

export const THEMES = {
  night: {
    ground: HEX.night,
    text: HEX.paper,
    quiet: HEX.nightMuted,
    chip: HEX.nightLine,
    chipText: HEX.paper,
    value: HEX.threadNight,
    logo: 'on-dark',
  },
  paper: {
    ground: HEX.paper,
    text: HEX.ink,
    quiet: HEX.muted,
    chip: HEX.threadTint,
    chipText: HEX.thread,
    value: HEX.thread,
    logo: 'on-light',
  },
};
