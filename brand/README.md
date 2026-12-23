# Brand

The pengesa logo and the files to use it. Everything here is rebuilt by
`pnpm media brand` from `scripts/media/brand/`; edit the scripts, not the files.

## Which file

| You need | Take |
|---|---|
| The logo in an article, a slide or a page | `01-logo/horizontal/` |
| The logo in a square or narrow place | `01-logo/stacked/` |
| The logo with what the project does | `01-logo/slogan/` |
| The mark alone, where the name is already written | `01-logo/mark/` |
| The name alone, beside other names | `01-logo/wordmark/` |
| The icon of a page | `02-icons/favicon.svg`, `favicon.ico`, `favicon-16.png` to `-96.png` |
| The icon of an iPhone or an iPad | `02-icons/apple-touch-icon.png`, `app-icon-full-1024.png` |
| The icon of an Android app | `02-icons/android-maskable-*.png`, `android-monochrome-512.png` |
| An icon where nothing rounds the corners for you | `02-icons/app-icon-rounded-*.png` |
| A profile picture | `02-icons/profile-red-1080.png`; also on ink and on paper |
| The colours, type, spaces and motion, for a script | `tokens.json`, or `tokens.css` for a page |

A file of `01-logo/` says its form, its colour and, for a PNG, its width:
`pengesa-horizontal-on-dark-1024.png`. The widths are 512, 1024, 2048 and
4096. The ground is transparent. Take the SVG when you can, the PDF for a
printer. All text in the SVGs is converted to outlines: no font is needed to
show them.

| Colour | For |
|---|---|
| `on-light`, `on-dark` | The usual logo: red mark, name in ink or in paper |
| `black`, `white` | One colour, for print, stamps, or a ground that is red or busy |
| `red` | One colour, on a light ground |

The mark and the name alone come in `black`, `white` and `red`.

## The mark

*Pengesa* is Albanian for "the barrier". The mark is a stepped lozenge, the
motif woven into Albanian kilims, with an arched gate cut through it: a
pattern that also reads as a wall with a door in it. It is drawn on a
64-unit grid, so every edge falls on a whole pixel at 32 and 64 px.

![The logo with an empty band around it, as wide as a quarter of the mark](01-logo/clear-space.svg)

**Room.** Keep a quarter of the mark free on every side.

**Smallest width.** Below it, take a simpler form.

| Form | On a screen | In print |
|---|---|---|
| Mark | 16 px | 5 mm |
| Name alone | 56 px | 14 mm |
| Stacked | 64 px | 16 mm |
| Side by side | 80 px | 20 mm |
| With the slogan | 240 px | 50 mm |

## Colours

| Name | Hex | Where |
|---|---|---|
| Red | `#C8161D` | The mark. White text on it passes WCAG AA (5.9:1) |
| Ink | `#141414` | Dark backgrounds, text on light |
| Paper | `#FAFAF7` | Light backgrounds, text on dark |

Red on ink is 3.1:1: fine for the mark, too low for small text. The other
colours, the ones of the site, are in `tokens.json` with their use.

## Type

- **Space Grotesk**, bold for the name and for headings in images, regular for
  the slogan.
- **JetBrains Mono** for code and terminal text in images and videos.

Both are under the [SIL Open Font Licence 1.1](https://openfontlicense.org)
and come from the `@fontsource` packages, which are development
dependencies only.

## The first names

These stay where they were, for the pages that link to them: `mark.svg`,
`mark-black.svg`, `mark-white.svg`, `mark-512.png`, `wordmark-on-light.svg`,
`wordmark-on-dark.svg`, `lockup-on-light.svg`, `lockup-on-dark.svg`,
`lockup-black.svg`, `lockup-white.svg`, `favicon.svg`, `favicon.ico`,
`avatar-512.png` (npm and GitHub) and `social-preview.png` (1280x640, GitHub
and link previews).

## Licence and use

The logo and the media in `docs/media/` are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use them in
articles, talks and videos about pengesa, with credit to the pengesa
project. The code stays Apache-2.0.

Do not use the logo in a way that suggests the project endorses you, your
product or your service, and do not change the mark itself (recolouring it
to one colour is fine).
