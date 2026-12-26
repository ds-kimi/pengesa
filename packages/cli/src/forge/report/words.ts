import { plural } from '../map/output/words.ts';
import type { Facts } from './facts/facts.ts';
import type { Row } from './facts/rows.ts';

export const MEANING =
  '"May reach" is meant: the map follows names in the code and runs nothing. It counts places to look at, not holes. A check in sight is a guess from its name, and says nothing about whether it is enough.';

export const PROOF =
  'Proved: it catches every attack case written for it, lets every normal one through, and at least one attack gets past the built-in rules and the other detectors without it. The cases are written by the authors of the app. Proved does not mean blocking: a detector only reports until it is turned on.';

/** What keeps a detailed report from being posted. */
export const PRIVATE =
  'This page names the ways in nobody watches. Keep it to yourself: the one to share is made without --details.';

/** What a detector showed, or that it did not. */
export function proofOfRow(row: Row): string {
  const { verdict, attacks, unsure, onlyHere, normal, traffic, wired, fails } = row;
  const text =
    verdict === 'proved'
      ? `${plural(attacks, 'attack')} caught, ${onlyHere} that nothing else refuses; ${plural(normal, 'normal case')} let through`
      : verdict === 'redundant'
        ? 'its attacks are refused without it'
        : 'its proof does not hold';
  const passed =
    verdict === 'proved' && unsure ? `; ${unsure} of the attacks only reported, never blocked` : '';
  const hits = traffic ? `; would report ${plural(traffic, 'recorded request')}` : '';
  const error = fails ? '; its check fails on a recorded request' : '';
  return `${text}${passed}${hits}${error}${wired ? '' : '; not in use'}`;
}

/** The totals under the detectors table. */
export function replayed({ requests }: Facts): string {
  return requests
    ? `${plural(requests, 'recorded request')} replayed.`
    : 'No recorded traffic was replayed.';
}
