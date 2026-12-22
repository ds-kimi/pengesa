import type { ReactNode } from 'react';
import styles from './text.module.css';

/** The words of somebody, with who said them and where. */
export function Quote({ by, children }: { by: string; children: ReactNode }) {
  return (
    <figure className={styles.quote} data-block="quote">
      <blockquote>{children}</blockquote>
      <figcaption>{by}</figcaption>
    </figure>
  );
}
