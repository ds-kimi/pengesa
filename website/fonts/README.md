# Fonts

Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono, Latin subset, variable weight,
under the SIL Open Font License 1.1 ([`LICENSE`](LICENSE)). The files are the ones
published in `@fontsource-variable/atkinson-hyperlegible-next` and
`@fontsource-variable/atkinson-hyperlegible-mono`, unchanged apart from their names.

`share.ttf` is `text.woff2` at weight 700, unpacked: the library that draws the pictures for sharing
reads neither variable fonts nor WOFF2. It is used during the build and never served.

Why these two: see "Type" in [`../DESIGN.md`](../DESIGN.md).
