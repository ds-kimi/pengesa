import { headerParam } from '../content-type.ts';
import { MAX_FIELDS } from '../types.ts';

const BOUNDARY = /(?:^|;)\s*boundary\s*=\s*(?:"([^"]*)"|([^;]*))/gi;

/**
 * Every `boundary` parameter of the content type. Parsers disagree on which
 * one counts when there are two, so a body is read with each.
 */
function boundariesOf(contentType: string): string[] {
  const found = [...contentType.matchAll(BOUNDARY)].map((m) => (m[1] ?? m[2] ?? '').trim());
  return [...new Set(found.filter(Boolean))];
}

function readPart(part: string): [string, string] | undefined {
  const crlf = part.indexOf('\r\n\r\n');
  const sep = crlf === -1 ? part.indexOf('\n\n') : crlf;
  if (sep === -1) return undefined;
  const head = part.slice(0, sep);
  let value = part.slice(sep + (crlf === -1 ? 2 : 4));
  if (value.endsWith('\r\n')) value = value.slice(0, -2);
  else if (value.endsWith('\n')) value = value.slice(0, -1);
  const disposition = /content-disposition:([^\r\n]*)/i.exec(head)?.[1] ?? '';
  const name = headerParam(disposition, 'name') ?? '';
  const filename = headerParam(disposition, 'filename');
  return [name, filename ?? value];
}

/**
 * Minimal multipart reader: text fields become values, file parts
 * contribute their file name only. Never throws.
 */
export function parseMultipart(
  body: string,
  contentType: string,
  limit: number = MAX_FIELDS,
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const boundary of boundariesOf(contentType)) {
    for (const part of body.split(`--${boundary}`).slice(1)) {
      if (out.length >= limit || part.startsWith('--')) break;
      const field = readPart(part);
      if (field) out.push(field);
    }
  }
  return out;
}
