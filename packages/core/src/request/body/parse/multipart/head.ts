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
];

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
 * The lines of the header `name`, folded ones joined. A line that starts with
 * a blank is also one of its own, and blanks may stand before the colon: undici.
 */
function linesOf(head: string, name: string): readonly string[] {
  const lines = head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
  const indented = head.split(/\r?\n/).filter((line) => /^[ \t]/.test(line));
  const start = new RegExp(`^[ \\t]*${name}[ \\t]*:`, 'i');
  return [lines, indented].flatMap((list) => [
    ...ends(
      list.filter((line) => start.test(line)),
      4,
    ),
  ]);
}

/**
 * Reads the head of a part. A part with two `Content-Disposition` lines is a
 * file to one parser and a field to the next, so all of them count.
 */
export function readHead(head: string): PartHead {
  const out: PartHead = { names: [], files: [], field: false, charsets: [], base64: false };
  const lines = linesOf(head, 'content-disposition');
  for (const line of lines.length ? lines : ['']) {
    for (const how of line.includes('\\') ? PARAMS : PARAMS.slice(1)) {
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
