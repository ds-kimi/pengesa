// 02-icons. The mark takes 58 % of a square that is cut to a circle, which
// leaves it clear of the crop. Android keeps only the middle 80 % of a
// maskable icon and of a monochrome one, and the same share fits there.
// https://developer.android.com/develop/ui/views/launch/icon_design_adaptive
// https://web.dev/articles/maskable-icon (both read 2026-12-23)
import { INK, PAPER, RED } from '../mark.mjs';

const WHITE = '#FFFFFF';
const onRed = { ground: RED, mark: WHITE, share: 0.58 };

/** `round: true` marks what a system may cut to a circle of `safe` x the side. */
export const ICONS = {
  'app-icon-full': { icon: { ...onRed, share: 0.64 }, sizes: [1024] },
  'app-icon-rounded': {
    icon: { ...onRed, share: 0.64, rounded: true },
    sizes: [192, 512, 1024],
    transparent: true,
  },
  'android-maskable': { icon: onRed, sizes: [192, 512], round: true, safe: 0.8 },
  'android-monochrome': {
    icon: { mark: WHITE, share: 0.58 },
    sizes: [512],
    transparent: true,
    round: true,
    safe: 0.8,
  },
  'profile-red': { icon: onRed, sizes: [400, 1080], round: true, safe: 1 },
  'profile-ink': {
    icon: { ground: INK, mark: RED, share: 0.58 },
    sizes: [400, 1080],
    round: true,
    safe: 1,
  },
  'profile-paper': {
    icon: { ground: PAPER, mark: RED, share: 0.58 },
    sizes: [400, 1080],
    round: true,
    safe: 1,
  },
};

const square = (file, side, rest) => ({ file, width: side, height: side, ...rest });
const favicon = { draw: 'logo', form: 'mark', colours: 'red', transparent: true };

export const ICON_FORMATS = [
  square('02-icons/favicon.svg', 64, favicon),
  square('02-icons/favicon.ico', 48, { ...favicon, sizes: [16, 32, 48] }),
  ...[16, 32, 48, 96].map((side) => square(`02-icons/favicon-${side}.png`, side, favicon)),
  square('02-icons/apple-touch-icon.png', 180, {
    draw: 'icon',
    icon: ICONS['app-icon-full'].icon,
  }),
  ...Object.entries(ICONS).flatMap(([name, { icon, sizes, transparent }]) => [
    square(`02-icons/${name}.svg`, 512, { draw: 'icon', icon }),
    ...sizes.map((side) =>
      square(`02-icons/${name}-${side}.png`, side, { draw: 'icon', icon, transparent }),
    ),
  ]),
];
