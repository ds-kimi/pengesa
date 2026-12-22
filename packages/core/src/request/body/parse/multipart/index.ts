import { web } from '../../../../web.ts';
import { bytesOf, utf8Of } from '../../text/bytes.ts';
import { charsetForms } from '../../text/charset.ts';
import { MAX_FIELDS } from '../../types.ts';
import { type PartHead, readHead } from './head.ts';
import { partsOf } from './parts.ts';

type Pairs = Array<[string, string]>;

/** Base64 the way `Buffer.from` reads it: whatever is no digit is skipped. */
function base64(content: string): string[] {
  const digits = (content.split('=')[0] as string).replace(/-/g, '+').replace(/_/g, '/');
  const clean = digits.replace(/[^A-Za-z0-9+/]/g, '');
  try {
    return [utf8Of(web.atob(clean.length % 4 === 1 ? clean.slice(0, -1) : clean))];
  } catch {
    return [];
  }
}

/** The texts parsers make of the content of a field: undici undoes base64, busboy the charset. */
function contents(content: string, head: PartHead): string[] {
  const encoded = head.charsets.flatMap((charset) => charsetForms(bytesOf(content), charset));
  return [utf8Of(content), ...encoded, ...(head.base64 ? base64(content) : [])];
}

/** A file name as sent and without its folders, which busboy and formidable cut off. */
function fileNames(name: string): string[] {
  return [name, name.replace(/^.*[/\\]/s, ''), name.replace(/^.*\\/s, '')];
}

/**
 * Minimal multipart reader: text fields become values, file parts
 * contribute their file name only. Never throws.
 */
export function parseMultipart(
  body: string,
  contentType: string,
  limit: number = MAX_FIELDS,
): Pairs {
  const out: Pairs = [];
  for (const { head, content } of partsOf(body, contentType)) {
    if (out.length >= limit) break;
    const { names, files, field } = readHead(head);
    const name = names[0] ?? '';
    if (files.length) out.push([name, files[0] as string]);
    if (field) out.push([name, content]);
  }
  return out;
}

/**
 * The same with every form a parser may give a name, a file name or a
 * value. `binary` is the body with one character per byte: a part names its
 * own charset, and busboy reads the names in latin1 unless told otherwise.
 */
export function multipartForms(binary: string, contentType: string): Pairs {
  const out: Pairs = [];
  for (const { head, content } of partsOf(binary, contentType)) {
    if (out.length >= MAX_FIELDS) break;
    const read = readHead(head);
    const names = new Set(read.names.flatMap((name) => [utf8Of(name), name]));
    const name = [...names][0] ?? '';
    const files = read.files.flatMap(fileNames).flatMap((file) => [utf8Of(file), file]);
    for (const other of [...names].slice(1)) out.push([other, '']);
    const texts = new Set([...files, ...(read.field ? contents(content, read) : [])]);
    for (const text of texts) out.push([name, text]);
  }
  return out;
}
