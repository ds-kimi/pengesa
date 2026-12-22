import type { ReactNode } from 'react';
import styles from './text.module.css';

interface AsideProps {
  title?: string;
  children: ReactNode;
}

/** What to keep if one reads nothing else. */
export function Summary({ title = 'In short', children }: AsideProps) {
  return (
    <aside className={styles.summary} data-block="summary">
      <p className={styles.title}>{title}</p>
      {children}
    </aside>
  );
}

/** Beside the subject: it can be skipped. What cannot be skipped is a `Callout`. */
export function Note({ title = 'Note', children }: AsideProps) {
  return (
    <aside className={styles.note} data-block="note">
      <p className={styles.title}>{title}</p>
      <div>{children}</div>
    </aside>
  );
}
