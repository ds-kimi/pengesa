import type { Token } from '../../../../packages/core/src/detect/sql/token.ts';
import type { Part } from '../../../components/ui/query/parts.ts';
import { labelOf } from './labels.ts';

interface Place {
  start: number;
  end: number;
}

const breach = (text: string, label?: string): Part =>
  label ? { text, as: 'breach', label } : { text, as: 'breach' };

/**
 * The start of a value that broke out of its string: what is still inside, then the character
 * that ends it. When the string does not end within the value, the last character took the
 * closing quote of the application with it.
 */
function fromInside(sql: string, token: Token, { start, end }: Place): Part[] {
  const closes = token.end <= end;
  const cut = closes ? token.innerEnd : end - 1;
  const last = breach(
    sql.slice(cut, Math.min(end, token.end)),
    closes ? 'closes the string' : 'takes the quote',
  );
  return cut > start ? [{ text: sql.slice(start, cut), as: 'value' }, last] : [last];
}

function pieceOf(sql: string, token: Token, place: Place): Part[] {
  const delimited = token.innerStart > token.start;
  if (delimited && token.start < place.start) return fromInside(sql, token, place);
  const text = sql.slice(Math.max(token.start, place.start), Math.min(token.end, place.end));
  return token.kind === 'space' ? [{ text }] : [breach(text, labelOf(token, text))];
}

/** Says each thing once, and says at least one. */
function thinOut(parts: Part[]): Part[] {
  const said = new Set<string>();
  const kept = parts.map((part): Part => {
    if (!part.label) return part;
    if (said.has(part.label)) return { text: part.text, as: 'breach' };
    said.add(part.label);
    return part;
  });
  const first = kept.findIndex((part) => part.as === 'breach');
  if (said.size || first < 0) return kept;
  return kept.map((part, i) => (i === first ? { ...part, label: 'read as code' } : part));
}

/** A value that became code, cut into the pieces the database reads. */
export function splitValue(sql: string, tokens: readonly Token[], place: Place): Part[] {
  const inside = tokens.filter((token) => token.end > place.start && token.start < place.end);
  return thinOut(inside.flatMap((token) => pieceOf(sql, token, place)));
}
