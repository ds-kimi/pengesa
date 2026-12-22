import type { Module } from '../modules/load.ts';

/** True for a mark a formatter adds or takes away: a last comma, a `;`, the `( )` of `(x) =>`. */
export function isLayout({ source: { toks, match } }: Module, i: number): boolean {
  const { k, v } = toks[i] as Module['source']['toks'][number];
  if (k !== 'p') return false;
  if (v === ',') return /^[)\]}]$/.test(toks[i + 1]?.v ?? '');
  if (v === '(') return match[i] === i + 2 && toks[i + 3]?.v === '=>';
  if (v === ')') return match[i] === i - 2 && toks[i + 1]?.v === '=>';
  return v === ';';
}

/**
 * The bracket that closes the body of a function opening at `i`, else `i`.
 * The body is code of its own: the calls in it have their own digest, and
 * a handler given to a wrapper would make every edit a change of the call.
 */
export function pastBody({ source: { toks, match } }: Module, i: number): number {
  if (toks[i]?.v !== '{' || (match[i] as number) < i) return i;
  if (toks[i - 1]?.v === '=>') return match[i] as number;
  const open = toks[i - 1]?.v === ')' ? (match[i - 1] as number) : -1;
  const isBody = toks[open - 1]?.v === 'function' || toks[open - 2]?.v === 'function';
  return isBody ? (match[i] as number) : i;
}
