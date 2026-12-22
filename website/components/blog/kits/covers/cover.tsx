import type { ReactNode } from 'react';
import type { kits, Post } from '../../../../lib/blog/post/types.ts';
import styles from './cover.module.css';
import { GateCover } from './gate.tsx';
import { BlueprintCover } from './paper/blueprint.tsx';
import { CaseCover } from './paper/case.tsx';
import { LedgerCover } from './paper/ledger.tsx';
import { TraceCover } from './trace.tsx';
import { WeaveCover } from './weave.tsx';
import { HIGH, WIDE } from './words.ts';

const covers: Record<(typeof kits)[number], (props: { title: string }) => ReactNode> = {
  weave: WeaveCover,
  trace: TraceCover,
  case: CaseCover,
  blueprint: BlueprintCover,
  ledger: LedgerCover,
  gate: GateCover,
};

/** The shapes alone, for the page and for the picture that is shared. */
export function Drawing({ post }: { post: Pick<Post, 'kit' | 'title'> }) {
  const Kit = covers[post.kit as keyof typeof covers];
  return <Kit title={post.title} />;
}

/** The title of the post, drawn word by word the way of its kit: no two covers are the same. */
export function Cover({ post }: { post: Post }) {
  return (
    <svg
      className={styles.cover}
      viewBox={`0 0 ${WIDE} ${HIGH}`}
      preserveAspectRatio="xMinYMid slice"
      role="img"
      aria-label={post.cover}
    >
      <Drawing post={post} />
    </svg>
  );
}
