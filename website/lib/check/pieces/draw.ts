import type { Token } from '../../../../packages/core/src/detect/sql/token.ts';
import type { Part } from '../../../components/ui/query/parts.ts';
import { SECOND_LINE, type WrittenQuery } from '../query.ts';
import { layLines } from './lines.ts';
import { splitValue } from './split.ts';

/** The closing quote stays with the value; the condition after it may go to the next line. */
const unhook = (text: string): Part[] =>
  text.split(/(?= AND)|(?<= )(?=AND)/).map((piece) => ({ text: piece }));

/** What the application wrote after the value: a comment opened by the value hides it. */
function rest(sql: string, tokens: readonly Token[], end: number): Part[] {
  const last = tokens.find((token) => token.start < end && token.end > end);
  const lost = last?.kind === 'comment' ? last.end : end;
  const parts = unhook(sql.slice(end, lost)).map(
    (part): Part => (part.text === ' ' ? part : { ...part, as: 'lost' }),
  );
  return [...parts, ...unhook(sql.slice(lost))];
}

/** The query as lines of parts, with the value whole, or in pieces when `broken`. */
export function drawQuery(
  query: Required<WrittenQuery>,
  tokens: readonly Token[],
  broken: boolean,
  label: string,
): Part[][] {
  const { sql, value } = query;
  const text = sql.slice(value.start, value.end);
  const pieces: Part[] = broken ? splitValue(sql, tokens, value) : [{ text, as: 'value', label }];
  return [
    [{ text: sql.slice(0, SECOND_LINE) }],
    ...layLines([
      { text: sql.slice(SECOND_LINE, value.start) },
      ...pieces,
      ...rest(sql, tokens, value.end),
    ]),
  ];
}

/** The value beside the query, for a driver that sends the two apart. */
export function drawParameter(sql: string, value: string, name: string): Part[][] {
  return [
    [{ text: sql.slice(0, SECOND_LINE) }],
    [{ text: sql.slice(SECOND_LINE) }],
    ...layLines([{ text: `${name} = ` }, { text: value, as: 'value', label: 'sent on its own' }]),
  ];
}
