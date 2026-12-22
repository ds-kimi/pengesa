import type { Block } from '../../../../../tests/support/docs.ts';
import type { Problem } from '../../../list.ts';

export const PAGE = 'README.md';

/** `why` is what was printed: the error without its stack, or the start when there is none. */
export function failed({ line }: Block, why: string): Problem {
  const start = why.search(/\w{0,40}Error: /);
  const said = start < 0 ? why.trim() : (why.slice(start).split('\n    at ')[0] ?? '');
  return `${PAGE}:${line}: this example does not run as written. ${said.slice(0, 600)} Correct it, or the code.`;
}
