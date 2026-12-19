import { htmlEntityDecode } from '../../../decode/entities.ts';
import { MAX_FIELDS, type UserValue } from '../types.ts';

const ATTRIBUTE = /\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const CDATA = '<![CDATA[';

interface Reader {
  out: UserValue[];
  /** Name of the element being read, used as the key of its text. */
  element: string;
}

function add(reader: Reader, key: string, text: string): void {
  const value = htmlEntityDecode(text).trim();
  if (value) reader.out.push({ source: 'body', key, value });
}

/** Reads the tag that starts at `at`; returns the offset after it. */
function readTag(body: string, at: number, reader: Reader): number {
  if (body.startsWith(CDATA, at)) {
    const close = body.indexOf(']]>', at);
    const end = close === -1 ? body.length : close;
    // Character data is taken as written: no entity is one inside it.
    const value = body.slice(at + CDATA.length, end);
    if (value) reader.out.push({ source: 'body', key: reader.element, value });
    return end + 3;
  }
  const close = body.indexOf('>', at);
  const tag = body.slice(at + 1, close === -1 ? body.length : close);
  const name = /^[\w:.-]+/.exec(tag)?.[0];
  if (name) reader.element = name;
  for (const [, key, double, single] of tag.matchAll(ATTRIBUTE))
    add(reader, key as string, double ?? single ?? '');
  return close === -1 ? body.length : close + 1;
}

/**
 * The text and the attribute values of an XML document, with entities
 * resolved, as the values an XML parser hands the application. It is a
 * scanner, not a parser: it never fails, and what is not well formed is
 * read as far as it makes sense.
 */
export function xmlValues(body: string, limit: number = MAX_FIELDS): UserValue[] {
  const reader: Reader = { out: [], element: '' };
  let at = 0;
  while (at < body.length && reader.out.length < limit) {
    const open = body.indexOf('<', at);
    const end = open === -1 ? body.length : open;
    if (end > at) add(reader, reader.element, body.slice(at, end));
    at = open === -1 ? body.length : readTag(body, open, reader);
  }
  return reader.out;
}
