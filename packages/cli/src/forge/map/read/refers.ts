import type { Source } from './lex/tokens.ts';

const KEYWORDS = new Set(
  `break case catch class const continue debugger default delete do else enum export extends
  finally for function if in instanceof interface let new of return static super switch throw try
  type typeof var void while with yield async await as from implements declare readonly public
  private protected abstract namespace satisfies keyof infer is null true false undefined string
  number boolean unknown any never object`.split(/\s+/),
);

const BEFORE_METHOD = new Set(['{', '}', ';', ',', 'async', 'static', 'public', 'private', 'get']);

/** `name(…) {` and `name(…): T` define a method; they do not call it. */
function definesMethod({ toks, match, parent }: Source, i: number): boolean {
  if (toks[i + 1]?.v !== '(' || toks[parent[i] as number]?.v !== '{') return false;
  const after = toks[(match[i + 1] as number) + 1]?.v;
  if (after !== '{' && after !== ':') return false;
  return BEFORE_METHOD.has(toks[i - 1]?.v ?? '') || toks[i]?.first === true;
}

/** False for a name that refers to nothing: a key, a label, a declaration's own name. */
export function refers(source: Source, i: number): boolean {
  const { toks, parent } = source;
  const before = toks[i - 1]?.v ?? '';
  if (['.', '?.', 'function', 'class'].includes(before)) return false;
  if (KEYWORDS.has(toks[i]?.v as string)) return toks[i]?.v === 'import' && toks[i + 1]?.v === '(';
  const isKey = toks[i + 1]?.v === ':' && (before === '{' || before === ',');
  if (isKey && toks[parent[i] as number]?.v === '{') return false;
  return !definesMethod(source, i);
}
