import type { Source, Tok } from '../../map/read/lex/tokens.ts';

/** One `import` or `export ... from`. */
export interface Named {
  spec: string;
  line: number;
  /** What stands between `import` or `export` and `from`. */
  clause: Tok[];
}

/** The tokens before the `from` at `end`, up to the word the statement starts with. */
function clauseOf({ toks, match }: Source, end: number): Tok[] {
  let at = end;
  while (at > 0 && !/^(import|export)$/.test(toks[at]?.v ?? ''))
    at = toks[at - 1]?.v === '}' ? (match[at - 1] as number) : at - 1;
  return toks.slice(at + 1, end);
}

/** The modules a file names in `import` and `export ... from`. */
export function modulesNamed(source: Source): Named[] {
  const { toks } = source;
  return toks.flatMap(({ k, v, line }, i) => {
    const before = toks[i - 1];
    const isSpec = k === 's' && before?.k === 'w' && /^(from|import)$/.test(before.v);
    return isSpec ? [{ spec: v, line, clause: clauseOf(source, i - 1) }] : [];
  });
}

/** What only computes. A type is gone when the file runs, and has a capital. */
const COMPUTES =
  /^(define(Detector|Cases)|neverFromClient|only(Files|Hosts|Queries)|ownedBy|queryShape|sequence|trap|[A-Z]\w*)$/;

/**
 * Why a file may not take what it does from `pengesa`: next to what makes a
 * detector, the package has what sends events to another server. None of
 * those has a word in it that `wordsRefused` knows.
 */
export function takenProblem({ clause }: Named): string | undefined {
  if (!clause.length) return undefined;
  if (clause.at(-1)?.v !== '}') return 'import what you use from it by name';
  const names = clause.flatMap((_, i) => {
    if (!/^[{,]$/.test(clause[i - 1]?.v ?? '')) return [];
    const isType = clause[i]?.v === 'type' && !/^(as|,|\})$/.test(clause[i + 1]?.v ?? '');
    return clause[isType ? i + 1 : i]?.v ?? [];
  });
  const other = names.find((name) => name !== '}' && !COMPUTES.test(name));
  return other && `\`${other}\` does more than compute`;
}
