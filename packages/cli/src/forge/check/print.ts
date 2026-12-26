import { plural } from '../map/output/words.ts';
import type { Result, Verdict } from './types.ts';

const SHOWN = 10;
const PAD = ' '.repeat(13);

function block(result: Result) {
  const { id, file, wired, verdict, reasons, attacks, unsure, onlyHere, normal, traffic } = result;
  const lines = verdict === 'proved' ? [] : [...reasons];
  if (verdict === 'proved')
    lines.push(
      `${plural(attacks, 'attack')} caught, ${onlyHere} that nothing else refuses; ${plural(normal, 'normal case')} let through`,
    );
  if (verdict === 'proved' && unsure)
    lines.push(`${unsure} of the attacks it only reports, also when it is set to block (unsure)`);
  if (traffic.length)
    lines.push(
      `${plural(traffic.length, 'recorded request')} it would report; read them before you block:`,
      ...traffic
        .slice(0, SHOWN)
        .map(
          ({ request, label, reason }) => `  ${request}${label ? ` (${label})` : ''}: ${reason}`,
        ),
      ...(traffic.length > SHOWN ? [`  and ${traffic.length - SHOWN} more: --json has them`] : []),
    );
  if (result.trafficError)
    lines.push(
      `its check fails on recorded requests, which then go through: ${result.trafficError}`,
    );
  if (!wired) lines.push('not in use: pengesa/detectors/index.ts does not import it');
  const name = id === file ? '' : `  ${file}`;
  return [
    `  ${verdict.padEnd(9)}  ${id}${name}`,
    ...lines.map((line) => PAD + line.replaceAll('\n', ' ')),
  ].join('\n');
}

/** The results for a terminal, the ones to work on first. */
export function resultsText(results: readonly Result[], requests: number): string {
  const order: Verdict[] = ['rejected', 'redundant', 'proved'];
  const sorted = order.flatMap((verdict) => results.filter((one) => one.verdict === verdict));
  const totals = [...order].reverse().flatMap((verdict) => {
    const n = results.filter((one) => one.verdict === verdict).length;
    return n ? [`${n} ${verdict}`] : [];
  });
  const traffic = requests
    ? `${plural(requests, 'recorded request')} replayed`
    : 'no recorded traffic to replay';
  return `${sorted.map((one) => `${block(one)}\n`).join('\n')}\n  ${totals.join(', ')}; ${traffic}\n`;
}
