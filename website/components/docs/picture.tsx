import type { ComponentProps } from 'react';
import styles from './prose.module.css';

/** Phones show an empty box until the video plays. `test/docs/pages.test.ts` looks for the file. */
const posterOf = (video: string) =>
  video.replace('/media/', '/posters/').replace(/\.mp4$/, '.webp');

/** Nothing moves by itself: a recording has controls, and its description is there to read. */
export function Picture({ src, alt }: ComponentProps<'img'>) {
  return (
    <>
      <video
        className={styles.video}
        controls
        muted
        playsInline
        preload="none"
        poster={posterOf(String(src))}
        width={1280}
        height={720}
        src={src}
      />
      <details className={styles.described}>
        <summary>What the video shows</summary>
        {alt}
      </details>
    </>
  );
}
