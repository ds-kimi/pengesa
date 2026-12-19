# Brand

The pengesa logo and the files to use it. Everything here is rebuilt by
`pnpm media` from `scripts/media/brand/`; edit the scripts, not the files.

## The mark

*Pengesa* is Albanian for "the barrier". The mark is a stepped lozenge, the
motif woven into Albanian kilims, with an arched gate cut through it: a
pattern that also reads as a wall with a door in it. It is drawn on a
64-unit grid, so every edge falls on a whole pixel at 16, 32 and 64 px.

| File | Use |
|---|---|
| `mark.svg` | The mark in red, on light or dark backgrounds |
| `mark-black.svg`, `mark-white.svg` | One colour, for print, stamps and embossing |
| `mark-512.png` | The red mark as a 512 px PNG with a transparent background |
| `wordmark-on-light.svg`, `wordmark-on-dark.svg` | The name alone |
| `lockup-on-light.svg`, `lockup-on-dark.svg` | Mark and name side by side, the usual logo |
| `lockup-black.svg`, `lockup-white.svg` | The same in one colour |
| `favicon.svg`, `favicon.ico` | Browser icon; the .ico holds 16, 32 and 48 px |
| `avatar-512.png` | Square avatar for npm and GitHub (shown in a circle: the mark keeps clear of the edge) |
| `social-preview.png` | 1280x640 image for the GitHub repository settings and link previews |

All text in the SVGs is converted to outlines: no font is needed to show them.

## Colours

| Name | Hex | Where |
|---|---|---|
| Red | `#C8161D` | The mark. White text on it passes WCAG AA (5.9:1) |
| Ink | `#141414` | Dark backgrounds, text on light |
| Paper | `#FAFAF7` | Light backgrounds, text on dark |

Red on ink is 3.1:1: fine for the mark, too low for small text.

## Type

- **Space Grotesk** Bold for the name and for headings in images.
- **JetBrains Mono** for terminal text in the demo recording.

Both are under the [SIL Open Font Licence 1.1](https://openfontlicense.org)
and come from the `@fontsource` packages, which are development
dependencies only.

## Licence and use

The logo and the media in `docs/media/` are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use them in
articles, talks and videos about pengesa, with credit to the pengesa
project. The code stays Apache-2.0.

Do not use the logo in a way that suggests the project endorses you, your
product or your service, and do not change the mark itself (recolouring it
to one colour is fine).
