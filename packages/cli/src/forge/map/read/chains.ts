import type { Source } from './lex/tokens.ts';
import { afterTypeArguments } from './members.ts';
import { refers } from './refers.ts';

/** One step of a chain: `.name`, with its arguments when it is called there. */
export interface Step {
  name: string;
  line: number;
  /** The `(` or the backtick of the call; absent when it is only read. */
  call?: number;
}

/** `root.a.b(…).c(…)`: what a piece of code refers to, from the name it starts with. */
export interface Chain {
  /** The first token. */
  at: number;
  root: Step;
  steps: Step[];
  /** After `new`. */
  made: boolean;
  to: number;
}

/** The call that follows the name before `i`: past `!` and type arguments. */
function callAt(source: Source, i: number): number | undefined {
  const { toks, match } = source;
  const past =
    toks[i]?.v === '!' ? i + 1 : toks[i]?.v === '?.' && toks[i + 1]?.v === '(' ? i + 1 : i;
  const at = afterTypeArguments(source, past, ['(', '`']);
  const v = toks[at]?.v;
  return toks[at]?.k === 'p' && (v === '(' || v === '`') && (match[at] as number) > at
    ? at
    : undefined;
}

/** The name at `i`, and where the chain goes on after it. */
function stepAt(source: Source, i: number): { step: Step; next: number } {
  const call = callAt(source, i + 1);
  const { v: name, line } = source.toks[i] as Source['toks'][number];
  if (call === undefined) return { step: { name, line }, next: i + 1 };
  return { step: { name, line, call }, next: (source.match[call] as number) + 1 };
}

function chainAt(source: Source, at: number): Chain {
  const { toks, match } = source;
  const { step: root, next } = stepAt(source, at);
  const steps: Step[] = [];
  let i = next;
  while (i < toks.length) {
    if (toks[i]?.v === '!' && toks[i + 1]?.v === '.') i++;
    const dot = toks[i]?.v === '.' || toks[i]?.v === '?.';
    const name = i + (toks[i + 1]?.v === '#' ? 2 : 1);
    if (dot && toks[name]?.k === 'w') {
      const { step, next: after } = stepAt(source, name);
      steps.push(step);
      i = after;
    } else if (toks[i]?.v === '[' && (match[i] as number) > i) {
      // `client[model].findMany()`: which one is only known at run time, the method is not.
      const isText = toks[i + 1]?.k === 's' && match[i] === i + 2;
      const name = isText ? (toks[i + 1]?.v as string) : '[…]';
      steps.push({ name, line: toks[i]?.line as number });
      i = (match[i] as number) + 1;
    } else break;
  }
  return { at, root, steps, made: toks[at - 1]?.v === 'new', to: i - 1 };
}

/** Every chain of the file, in the order of the code. */
export function chainsOf(source: Source): Chain[] {
  const found: Chain[] = [];
  source.toks.forEach(({ k }, i) => {
    if (k === 'w' && refers(source, i)) found.push(chainAt(source, i));
  });
  return found;
}
