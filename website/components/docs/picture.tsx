import type { ComponentProps } from 'react';
import styles from './prose.module.css';

/** Nothing moves by itself: a recording has controls, and its description is there to read. */
export function Picture({ src, alt }: ComponentProps<'img'>) {
  return (
    <>
      <video className={styles.video} controls muted playsInline preload="metadata" src={src} />
      <details className={styles.described}>
        <summary>What the video shows</summary>
        {alt}
      </details>
    </>
  );
}
