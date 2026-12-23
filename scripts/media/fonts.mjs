// The two typefaces of every image, both under the SIL Open Font Licence
// 1.1 and taken from the @fontsource packages: Space Grotesk for words,
// JetBrains Mono for terminals. Inlined, so a frame never depends on the
// fonts installed on the machine that renders it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const FACES = [
  { family: 'Grotesk', pkg: 'space-grotesk', weight: 400 },
  { family: 'Grotesk', pkg: 'space-grotesk', weight: 700 },
  { family: 'Mono', pkg: 'jetbrains-mono', weight: 400 },
  { family: 'Mono', pkg: 'jetbrains-mono', weight: 700 },
];

/** Path of one face's file: WOFF for the outlines, which are read without a browser, WOFF2 for a page. */
export function fontFile(pkg, weight, ending = 'woff') {
  return require.resolve(`@fontsource/${pkg}/files/${pkg}-latin-${weight}-normal.${ending}`);
}

/** @font-face rules with the data inlined; a page set from a string cannot load file URLs. */
export function fontCss() {
  return FACES.map(({ family, pkg, weight }) => {
    const data = readFileSync(fontFile(pkg, weight, 'woff2')).toString('base64');
    return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
  }).join('');
}
