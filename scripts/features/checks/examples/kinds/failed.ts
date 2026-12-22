import type { Block } from '../../../../../tests/support/docs.ts';
import type { Problem } from '../../../list.ts';

export const PAGE = 'README.md';

/** `why` is what was printed: the error without its stack, or the start when there is none. */
export function failed({ line }: Block, why: string): Problem {
  const said =
    /(?:^|\n)(\w*Error\b[\s\S]*?)(?=\n {4}at |$)/.exec(why)?.[1] ?? why.trim().slice(0, 600);
  return `${PAGE}:${line}: this example does not run as written. ${said} Correct it, or the code.`;
}
