import { cell } from '../map/output/markdown.ts';
import { plural } from '../map/output/words.ts';
import { STATES } from './facts/coverage.ts';
import type { Facts } from './facts/facts.ts';
import { table } from './table.ts';
import { MEANING, PRIVATE, PROOF, proofOfRow, replayed } from './words.ts';

function detectors(facts: Facts): string[] {
  if (!facts.detectors.length) return ['## Detectors', 'None written yet.'];
  const rows = facts.detectors.map((row) => {
    const { id, on, verdict, where, why } = row;
    const own = [id, on, where, verdict, proofOfRow(row)];
    return why === undefined ? own : [...own, why];
  });
  const head = ['Detector', 'Looks at', 'Where', 'Proof', 'Shown by its cases'];
  if (facts.open) head.push('Why');
  return ['## Detectors', table(head, rows), PROOF, replayed(facts)];
}

function open({ open: list }: Facts): string[] {
  if (!list?.length) return [];
  const rows = list.map(({ id, reaches, at }) => [id, reaches, at]);
  return [`## ${STATES.open}`, table(['Way in', 'May reach', 'Code'], rows)];
}

function reach({ states, columns, kinds }: Facts): string[] {
  const looked = states.map(({ label, count }) => [label, count]);
  const rows = kinds.map(({ label, total, cells }) => [label, total, ...cells]);
  return [
    ...(looked.length ? [table(['Of those', 'Ways in'], looked)] : []),
    MEANING,
    '## What they may reach',
    rows.length ? table(['Kind', 'Ways in', ...columns], rows) : 'No way in was found.',
  ];
}

/** The report as Markdown, for a pull request or a post. */
export function reportMarkdown(facts: Facts): string {
  const { name, date, frameworks, size, ways, reaching, unseen } = facts;
  return `${[
    `# ${cell(name)}: ways in and detectors`,
    [...frameworks, size, date].join(' · '),
    ...(facts.open ? [`**${PRIVATE}**`] : []),
    `${plural(ways, 'way')} into this app, ${reaching} of them may reach a dangerous call.`,
    ...reach(facts),
    ...detectors(facts),
    ...open(facts),
    '## Not seen by the map',
    unseen.map((line) => `- ${line}`).join('\n'),
    'Made with `npx pengesa forge report`: https://github.com/ds-kimi/pengesa',
  ].join('\n\n')}\n`;
}
