import { type Html, html } from '../../../dashboard/view/html.ts';
import type { Facts } from '../facts/facts.ts';
import type { Row } from '../facts/rows.ts';
import { PROOF, proofOfRow, replayed } from '../words.ts';

function detector(row: Row): Html {
  const { id, on, verdict, where, why } = row;
  return html`<tr><td><code>${id}</code>${why && html`<span class="why">${why}</span>`}</td>
<td><span class="${verdict === 'proved' ? '' : 'bad'}">${verdict}</span><span class="why">${proofOfRow(row)}</span></td><td>${on}</td><td>${where}</td></tr>`;
}

export function detectors(facts: Facts): Html {
  if (!facts.detectors.length)
    return html`<p>None written yet. The built-in rules of pengesa do not know the rules of one app: who owns what, and what must never come from the client.</p>`;
  return html`<div class="wide"><table class="detectors"><thead><tr><th>Detector</th><th>Proof</th><th>Looks at</th><th>Where</th></tr></thead><tbody>${facts.detectors.map(detector)}</tbody></table></div>
<p class="muted">${PROOF} ${replayed(facts)}</p>`;
}
