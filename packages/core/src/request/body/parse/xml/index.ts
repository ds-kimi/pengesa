import { htmlEntityDecode } from '../../../../decode/entities.ts';
import { isReached, type Limit, MAX_FIELDS, type UserValue } from '../../types.ts';
import { declaredEntities, type Entities, resolveEntities } from './entities.ts';

const ATTRIBUTE = /\s([^\s="'<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** A tag up to the `>` that ends it, which one inside a quoted value does not. */
const TAG = /<(?:[^>"']+|"[^"]*"|'[^']*')*>?/y;
/** Markup in the middle of a text, with where each kind ends. */
const INSIDE = [
  ['<![CDATA[', ']]>'],
  ['<!--', '-->'],
  ['<?', '?>'],
] as const;

interface Reader {
  out: UserValue[];
  /** Name of the element being read, used as the key of its text. */
  element: string;
  /** The text since the last tag, in the pieces it was written in. */
  pieces: string[];
  entities: Entities;
}

/** Ends a text: the parser gives it whole, or one value for each piece. */
function flush({ out, element, pieces }: Reader): void {
  for (const text of new Set([pieces.join(''), ...pieces])) {
    const value = text.trim();
    if (value) out.push({ source: 'body', key: element, value });
  }
  pieces.length = 0;
}

/** Skips a comment or an instruction, or takes character data as written. */
function readInside(body: string, at: number, reader: Reader): number | undefined {
  const kind = INSIDE.find(([open]) => body.startsWith(open, at));
  if (!kind) return undefined;
  const [open, close] = kind;
  const found = body.indexOf(close, at + open.length);
  const end = found === -1 ? body.length : found;
  if (open === '<![CDATA[') reader.pieces.push(body.slice(at + open.length, end));
  return end + close.length;
}

/** Reads the tag that starts at `at`; returns the offset after it. */
function readTag(body: string, at: number, reader: Reader): number {
  flush(reader);
  TAG.lastIndex = at;
  const tag = TAG.exec(body)?.[0] ?? '<';
  const name = /^<([^\s/>!?="']+)/.exec(tag)?.[1];
  if (name) reader.element = name;
  for (const [, key, double, single] of tag.matchAll(ATTRIBUTE)) {
    const value = resolveEntities(double ?? single ?? '', reader.entities).trim();
    if (value) reader.out.push({ source: 'body', key: key as string, value });
  }
  return at + tag.length;
}

/**
 * The text and the attribute values of an XML document, with entities
 * resolved, as the values an XML parser hands the application. It is a
 * scanner, not a parser: it never fails, and what is not well formed is
 * read as far as it makes sense.
 */
export function xmlValues(body: string, limit: Limit = MAX_FIELDS): UserValue[] {
  const reader: Reader = { out: [], element: '', pieces: [], entities: declaredEntities(body) };
  let at = 0;
  while (at < body.length && !isReached(limit, reader.out.length)) {
    const open = body.indexOf('<', at);
    const end = open === -1 ? body.length : open;
    if (end > at) reader.pieces.push(resolveEntities(body.slice(at, end), reader.entities));
    at = open === -1 ? end : (readInside(body, open, reader) ?? readTag(body, open, reader));
  }
  flush(reader);
  // What stands in one of them is still found where the application writes it out.
  if (reader.entities.cut)
    for (const [key, value] of reader.entities.declared) {
      if (isReached(limit, reader.out.length)) break;
      reader.out.push({ source: 'body', key, value: htmlEntityDecode(value) });
    }
  return reader.out;
}
