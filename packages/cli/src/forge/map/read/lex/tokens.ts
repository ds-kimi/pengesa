import { tokenizeJs } from '@pengesa/core';
import { link } from './brackets.ts';
import { withoutTagQuotes, withoutTagSlashes } from './tags.ts';

/** `w` word, `s` quoted string, `t` template text, `n` number, `r` regular expression, `p` the rest. */
export interface Tok {
  k: 'w' | 's' | 't' | 'n' | 'r' | 'p';
  v: string;
  line: number;
  /** True for the first token of its line: where a statement without `;` may end. */
  first: boolean;
}

/** One file, read into tokens, with every bracket matched. */
export interface Source {
  /** From the root of the app, with `/`. */
  path: string;
  text: string;
  toks: Tok[];
  /** For a bracket, the index of its partner; -1 otherwise. */
  match: Int32Array;
  /** The index of the bracket each token is directly inside; -1 at the top. */
  parent: Int32Array;
  /** The index of the `{` around each token, whatever else is between them; -1 at the top. */
  block: Int32Array;
  /** A bracket has no partner: part of the file was not understood. */
  unbalanced: boolean;
}

type Raw = ReturnType<typeof tokenizeJs>[number];

/** Length in raw tokens and the kind of a comment or literal at `i`, 0 when it is neither. */
function literalAt(raws: Raw[], text: string, i: number): { size: number; k?: 's' | 'r' } {
  const { kind, start, end } = raws[i] as Raw;
  if (kind !== 'syntax') return { size: 0 };
  const v = text.slice(start, end);
  const inside = raws[i + 1]?.kind === 'text' ? 1 : 0;
  const closing = raws[i + 1 + inside];
  const close = closing && text.slice(closing.start, closing.end);
  if (v === '//') return { size: 1 + inside };
  if (v === '/*') return { size: 1 + inside + (close === '*/' ? 1 : 0) };
  if (v === "'" || v === '"' || (v === '/' && inside))
    return { size: 1 + inside + (close === v ? 1 : 0), k: v === '/' ? 'r' : 's' };
  return { size: 0 };
}

const JOINED = ['...', '=>', '?.'];
/** The first line of a script. It is no comment to the tokens: a `/*` in it would hide the code below. */
const SHEBANG = /^\uFEFF?#!.*/;
const KINDS = { word: 'w', number: 'n', text: 't', syntax: 'p' } as const;

/** Reads a file into the tokens the map works on: no comments, no spaces. */
export function readSource(path: string, original: string): Source {
  const code = original.replace(SHEBANG, (line) => ' '.repeat(line.length));
  // Only a `.ts` file is sure to hold no tag.
  if (/\.[cm]?ts$/.test(path)) return read(path, original, code);
  const text = withoutTagSlashes(code);
  const source = read(path, original, text);
  if (!source.unbalanced) return source;
  const again = read(path, original, withoutTagQuotes(text));
  return again.unbalanced ? source : again;
}

function read(path: string, original: string, text: string): Source {
  const raws = tokenizeJs(text);
  const toks: Tok[] = [];
  let line = 1;
  let last = 0;
  let counted = 0;
  const add = (k: Tok['k'], v: string, start: number) => {
    for (; counted < start; counted++) if (text.charCodeAt(counted) === 10) line++;
    toks.push({ k, v, line, first: line !== last });
    last = line;
  };
  for (let i = 0; i < raws.length; i++) {
    const { kind, start, end } = raws[i] as Raw;
    if (kind === 'space') continue;
    const { size, k } = literalAt(raws, text, i);
    if (size) {
      const close = (raws[i + size - 1] as Raw).end;
      if (k) add(k, text.slice(end, Math.max(end, close - 1)), start);
      i += size - 1;
      continue;
    }
    const joined = kind === 'syntax' && JOINED.find((mark) => text.startsWith(mark, start));
    add(KINDS[kind], joined || text.slice(start, end), start);
    if (joined) i += joined.length - 1;
  }
  return { path, text: original, toks, ...link(toks) };
}
