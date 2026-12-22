import { LiveCheck } from '../../../components/check/live-check.tsx';
import type { Part } from '../../../components/ui/query/parts.ts';
import { Query } from '../../../components/ui/query/query.tsx';
import { answer } from '../../check/answer.ts';
import { examples } from '../../check/examples.ts';
import type { Answer, Input, Way } from '../../check/types.ts';

const WAYS: Record<Way, string> = {
  pasted: 'pasted between quotes',
  doubled: 'between quotes, its own doubled',
  number: 'pasted without quotes',
  parameter: 'sent as a parameter',
};

/** The query as it is sent, and under it what each piece does. */
function queryWords(lines: Part[][]): string {
  const sql = lines.map((line) => line.map(({ text }) => text).join('')).join('\n');
  const pieces = lines.flat().filter(({ label }) => label);
  const said = pieces.map(({ text, label }) => `- \`${text.trim()}\`: ${label}`);
  return `\n\n\`\`\`sql\n${sql}\n\`\`\`\n\n${said.join('\n')}\n\n`;
}

const cell = (text: string) => text.replaceAll('|', '\\|');

/** The live check for who cannot run it: its first answer, then the one for each example. */
function checkWords(start: Input, still: Answer): string {
  const rows = examples.map(({ name, value, way, dialect }) => {
    const { headline } = answer(value, { way, dialect });
    return `| ${name} | \`${cell(value)}\` | ${WAYS[way]} | ${dialect} | ${headline} |`;
  });
  return [
    `\n\n*Figure: on the page, you type a value and the SQL detector of pengesa answers in the browser. Nothing is sent. It opens on \`${start.value}\`, ${WAYS[start.way]}, on ${start.dialect}:*`,
    queryWords(still.lines).trim(),
    `**${still.headline}.** ${still.detail}${still.reason ? ` Reason given by pengesa: \`${still.reason}\`.` : ''}`,
    [
      '| Example | Value | In the query | Database | Answer |',
      '|---|---|---|---|---|',
      ...rows,
    ].join('\n'),
    '',
  ].join('\n\n');
}

/** What a figure says in words. Nothing for an element that is not one. */
export function figureWords(type: unknown, props: Record<string, unknown>): string | undefined {
  if (type === LiveCheck) return checkWords(props.start as Input, props.still as Answer);
  return type === Query ? queryWords(props.lines as Part[][]) : undefined;
}
