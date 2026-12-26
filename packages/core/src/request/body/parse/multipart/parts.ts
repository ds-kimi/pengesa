import { listed } from '../../listed.ts';

/** One part as it was sent: its header lines, and what follows the blank line. */
export interface Part {
  head: string;
  content: string;
}

const BOUNDARY = /(?:^|;)\s*boundary\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/gi;
/** A line that is followed by the header of a part. */
const DELIMITER = /(?:^|\n)--([^\r\n]+)\r?\n(?=content-)/gi;
/** Delimiters taken from the body itself, next to those of the content type. */
const MAX_FOUND = 4;

/**
 * Every boundary the body may be cut at. Parsers disagree on which
 * parameter counts when there are two, and on quotes, escapes and blanks in
 * it, so the lines that stand where a boundary does are tried as well.
 */
function boundariesOf(body: string, contentType: string): Set<string> {
  const named = new Set<string>();
  for (const [, quoted, token] of listed(contentType, 'boundary', BOUNDARY)) {
    if (quoted) named.add(quoted.replace(/\\(.)/g, '$1'));
    // In a list of types the next one is not part of the boundary.
    else for (const text of [token, token?.split(',')[0]]) if (text?.trim()) named.add(text.trim());
  }
  if (!/boundary/i.test(contentType)) return named;
  const most = named.size + MAX_FOUND;
  for (const [, line] of body.matchAll(DELIMITER)) {
    if (named.size >= most) break;
    named.add(line as string);
  }
  return named;
}

/**
 * The parts between delimiters. The blank line before a value can also be
 * read as the line break of a delimiter. The part then ends there for some,
 * while to formidable the value goes on with the delimiter in it, and to
 * busboy without it, or without what looks like the head of a part. So what
 * follows a head like that counts as its value in all three ways. A head with
 * no blank line at all is the same: busboy reads on past the delimiter, and
 * the file that follows is the value of the first field, or the one after it.
 */
function partsBetween(pieces: string[], boundary: string, eol: string): Part[] {
  const parts: Part[] = [];
  // The first head without its blank line, and the last: one may be of a file, the other of a
  // field. An empty one, which is a field, stands for those between them.
  let open: string[] = [];
  let isPast = false;
  for (const piece of pieces) {
    const blank = piece.indexOf(eol + eol);
    const own = blank === -1 ? [] : [piece.slice(blank + 2 * eol.length)];
    for (const head of open)
      for (const content of [`--${boundary}${piece}`, piece.replace(/^[\r\n]+/, ''), ...own])
        parts.push({ head, content });
    for (const content of own) parts.push({ head: piece.slice(0, blank), content });
    if (!own.length)
      open =
        isPast || !open.length
          ? [piece]
          : [open[0] as string, ...(open.length > 1 ? [''] : []), piece];
    isPast = own.length > 0;
  }
  return parts;
}

/**
 * Heads that a delimiter cuts in two: busboy drops it and reads on, so a name
 * may start before it and end after it.
 */
function headsAcross(pieces: string[], eol: string): Part[] {
  const parts: Part[] = [];
  let joined = '';
  let from = 0;
  for (const [at, piece] of pieces.entries()) {
    const blank = piece.indexOf(eol + eol);
    joined += blank === -1 ? piece : piece.slice(0, blank);
    if (blank === -1 && at < pieces.length - 1) continue;
    if (at > from && /content-disposition/i.test(joined)) parts.push({ head: joined, content: '' });
    joined = '';
    from = at + 1;
  }
  return parts;
}

/**
 * Cuts where a line starts with the delimiter and nowhere else: a value may
 * hold the delimiter in the middle of a line, and is one value to the parser
 * of the application. Lone line feeds count only when no line ends in CRLF.
 * The first delimiter counts wherever it is: undici skips what comes before.
 */
function cut(body: string, boundary: string): Part[] {
  const first = Math.max(body.indexOf(`--${boundary}`), 0);
  for (const eol of ['\r\n', '\n']) {
    const pieces = `${eol}${body.slice(first)}`.split(`${eol}--${boundary}`).slice(1);
    const parts = partsBetween(pieces, boundary, eol);
    if (parts.length) return [...parts, ...headsAcross(pieces, eol)];
  }
  return [];
}

/** The parts of a multipart body, for every boundary it may have. */
export function partsOf(body: string, contentType: string): Part[] {
  return [...boundariesOf(body, contentType)].flatMap((boundary) => cut(body, boundary));
}
