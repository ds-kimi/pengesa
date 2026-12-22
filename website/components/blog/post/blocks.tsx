import type { ReactNode } from 'react';
import type { blockNames } from '../../../lib/blog/syntax/blocks.ts';
import { Callout } from '../../ui/callout/callout.tsx';

type Block = (props: { title?: string; children: ReactNode }) => ReactNode;

/** One for each name that `pnpm post check` accepts: the type keeps the two lists the same. */
export const blocks: Record<(typeof blockNames)[number], Block> = {
  Note: Callout,
};
