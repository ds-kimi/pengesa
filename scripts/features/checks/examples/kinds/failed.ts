import type { Block } from '../../../../../tests/support/docs.ts';
import type { Problem } from '../../../list.ts';

export const PAGE = 'README.md';

/** `why` is what was printed: its start is enough to see what went wrong. */
export const failed = ({ line }: Block, why: string): Problem =>
  `${PAGE}:${line}: this example does not run as written. ${why.trim().slice(0, 600)}`;
