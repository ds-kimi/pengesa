import { readSource, type Source } from '../../map/read/lex/tokens.ts';
import { LEADS_OUT, REFUSED } from './names.ts';
import { unclearSlash } from './slashes.ts';

/** A line that ends where the tokens do not say so: what follows would be misread. */
const HIDDEN_LINE = /[\u2028\u2029]|\r(?!\n)|\\\r?\n/;

/** True for a name that is only a label: `a.name`, `{ name: 1 }`, `name?: string`. */
function isLabel({ toks, parent }: Source, i: number): boolean {
  const before = toks[i - 1]?.v;
  if (before === '.' || before === '?.') return true;
  const next = toks[i + 1]?.v === '?' ? toks[i + 2]?.v : toks[i + 1]?.v;
  const inBraces = toks[parent[i] as number]?.v === '{';
  return next === ':' && inBraces && ['{', ',', ';'].includes(before ?? '');
}

function wordProblem(source: Source, i: number): string | undefined {
  const { v } = source.toks[i] as Source['toks'][number];
  if (LEADS_OUT.has(v)) return `\`${v}\` leads to code made from text`;
  // Asynchronous though no word around it says so: `Array.fromAsync`.
  if (v === 'fromAsync') return '`fromAsync`: a check must be synchronous';
  if (isLabel(source, i)) return undefined;
  if (v === 'async' || v === 'await') return `\`${v}\`: a check must be synchronous`;
  const next = source.toks[i + 1]?.v;
  if (v === 'import' && (next === '(' || next === '.')) return `\`import${next}\` loads code`;
  return REFUSED.has(v) ? `\`${v}\` reaches outside the check` : undefined;
}

/** The modules a file names in `import` and `export ... from`. */
export function modulesNamed({ toks }: Source): Array<{ spec: string; line: number }> {
  return toks.flatMap(({ k, v, line }, i) => {
    const before = toks[i - 1];
    const isSpec = k === 's' && before?.k === 'w' && /^(from|import)$/.test(before.v);
    return isSpec ? [{ spec: v, line }] : [];
  });
}

/**
 * What a detector file may not hold, each with its line: anything async,
 * and every name that reaches the network, the disk, the process, a timer
 * or code made from text. It reads tokens, so a word in a comment or in a
 * message is only a word. It is a check on honest code and on careless
 * code, not a sandbox: a detector is reviewed like any other file.
 */
export function wordsRefused(path: string, text: string): { source: Source; problems: string[] } {
  // As a `.ts` file: Node runs no tags, and reading for them could hide code after `</`.
  const source = readSource(`${path}.ts`, text);
  if (HIDDEN_LINE.test(text))
    return { source, problems: [`${path}: a line ends in a way this check cannot read`] };
  const unclear = unclearSlash(source);
  if (unclear !== undefined)
    return {
      source,
      problems: [`${path}:${unclear}: give this regular expression or division a name of its own`],
    };
  const problems = source.toks.flatMap(({ k, v, line }, i) => {
    let problem: string | undefined;
    if (k === 'w') problem = wordProblem(source, i);
    else if (k === 'p' && v === '\\') problem = 'a name is written with an escape';
    else if ((k === 's' || k === 't') && LEADS_OUT.has(v)) problem = `"${v}" leads to code`;
    return problem ? [`${path}:${line}: ${problem}`] : [];
  });
  return { source, problems };
}
