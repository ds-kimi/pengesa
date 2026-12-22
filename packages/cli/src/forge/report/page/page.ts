import { VERSION } from '@pengesa/core';
import { html, raw } from '../../../dashboard/view/html.ts';
import { plural } from '../../map/output/words.ts';
import type { Facts } from '../facts/facts.ts';
import { PRIVATE } from '../words.ts';
import { detectors } from './detectors.ts';
import { open, reach, states } from './parts.ts';
import { STYLE } from './style.ts';

/** The path of `brand/mark.svg`. */
export const MARK =
  'M26 4h12v8h8v8h8v8h8v8h-8v8h-8v8h-8v8H26v-8h-8v-8h-8v-8H2v-8h8v-8h8v-8h8zM28 46V25a4 4 0 0 1 8 0v21z';

/**
 * The report as one HTML file that works from anywhere. Its policy allows
 * its own style and nothing else, so it cannot load or run a thing even if a
 * name in it tried to.
 */
export function reportPage(facts: Facts): string {
  const { name, date, frameworks, size, ways, reaching, unseen } = facts;
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}: pengesa forge report</title>
<style>${raw(STYLE)}</style></head>
<body><header><p class="brand"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${MARK}"/></svg>pengesa</p>
<h1>${name}</h1><p class="muted">${[...frameworks, size, date].join(' · ')}</p>
${facts.open && html`<p class="private">${PRIVATE}</p>`}</header>
<main><p class="lead">${plural(ways, 'way')} into this app. ${reaching} may reach a database, a file, a command or another server.</p>
${states(facts)}
<h2>What they may reach</h2>${reach(facts)}
<h2>Detectors written for this app</h2>${detectors(facts)}
${open(facts)}
<h2>Not seen by the map</h2><ul>${unseen.map((line) => html`<li>${line}</li>`)}</ul></main>
<footer>Made with <code>npx pengesa forge report</code>, pengesa ${VERSION}. <a href="https://github.com/ds-kimi/pengesa">github.com/ds-kimi/pengesa</a></footer>
</body></html>
`.html;
}
