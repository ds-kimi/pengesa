import { charsetsToRead } from '../../text/wide.ts';
import { ends } from '../../types.ts';

/** What the header lines of a part say, in every way a parser may read them. */
export interface PartHead {
  names: string[];
  files: string[];
  /** True when some parser takes the part for a field, not for a file. */
  field: boolean;
  charsets: string[];
  base64: boolean;
}

// With and without backslash escapes: browsers send `\` as it is, and
// parsers do not agree on whether it escapes the quote after it.
const PARAMS = [
  /;\s*([^=;\s]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/g,
  /;\s*([^=;\s]+)\s*=\s*(?:"([^"]*)"|([^;]*))/g,
  // To undici the `;` can be left out, after a value in quotes or a blank;
  // a tab ends no encoded value.
  /(?:;\s*|(?<=["\s]))([^=;"\s]+)\s*=\s*(?:"([^"]*)"|((?<=\*=[ \t]*)[^; \r\n]*|[^;\s]*))/g,
];

/** The patterns that can make a difference for a line. */
function waysToRead(line: string): RegExp[] {
  const [escaped, plain, joined] = PARAMS as [RegExp, RegExp, RegExp];
  const isJoined = /"[^\s;="]+\s*=|[^;:\s]\s+[^\s;]/.test(line);
  return [...(line.includes('\\') ? [escaped] : []), plain, ...(isJoined ? [joined] : [])];
}

/**
 * The values of the parameter `name` in one header line, read one way. A line
 * of a megabyte can hold 100,000, and no parser takes one from the middle.
 */
function param(line: string, how: RegExp, name: string): string[] {
  const found = [...line.matchAll(how)].filter(([, key]) => key?.toLowerCase() === name);
  return ends(found).map(
    ([, , quoted, token]) => quoted?.replace(/\\(["\\])/g, '$1') ?? (token ?? '').trim(),
  );
}

/**
 * The lines of the header `name`, with folded ones joined and, for undici, not:
 * there a line that starts with a blank is one of its own. Blanks may stand
 * before the colon.
 */
function linesOf(head: string, name: string): readonly string[] {
  const start = new RegExp(`^[ \\t]*${name}[ \\t]*:`, 'i');
  const whole = head.replace(/\r?\n[ \t]+/g, ' ');
  return (whole === head ? [head] : [whole, head]).flatMap((text) => {
    const lines = text.split(/\r?\n/).filter((line) => start.test(line));
    return [...ends(lines, 4)];
  });
}

/**
 * Reads the head of a part. A part with two `Content-Disposition` lines is a
 * file to one parser and a field to the next, so all of them count.
 */
function readHead(head: string): PartHead {
  const out: PartHead = { names: [], files: [], field: false, charsets: [], base64: false };
  const lines = linesOf(head, 'content-disposition');
  for (const line of lines.length ? lines : ['']) {
    for (const how of waysToRead(line)) {
      const files = param(line, how, 'filename');
      const extended = param(line, how, 'filename*').map((text) =>
        text.replace(/^[^']*'[^']*'/, ''),
      );
      out.names.push(...param(line, how, 'name'));
      out.files.push(...[...files, ...extended].filter(Boolean));
      // Without a name it is a field to busboy, which takes the first of two.
      out.field ||= !(files.length + extended.length) || files.includes('');
    }
  }
  for (const line of linesOf(head, 'content-type'))
    out.charsets.push(...param(line, PARAMS[0] as RegExp, 'charset').map((c) => c.toLowerCase()));
  out.base64 = linesOf(head, 'content-transfer-encoding').some((line) => /base64/i.test(line));
  return out;
}

/** No form has a head like that. */
const LONG_HEAD = 2_048;

/**
 * Reads the heads of one body, each once: one can be that of every part after
 * it. A long one says the next time what kind of part it is, and its name when
 * that is not what makes it long: it could be a megabyte each time.
 */
export function headReader(): (head: string) => PartHead {
  const known = new Map<string, PartHead>();
  return (head) => {
    const again = known.get(head);
    if (again) return again;
    const read = readHead(head);
    const charsets = [...charsetsToRead(read.charsets)];
    const names = read.names.slice(0, 1).filter((name) => name.length < LONG_HEAD);
    known.set(head, head.length < LONG_HEAD ? read : { ...read, names, files: [], charsets });
    return read;
  };
}
