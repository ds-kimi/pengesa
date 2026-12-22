import { type ReactNode, useId } from 'react';
import styles from './term.module.css';

/** A word with its meaning one click away. The browser opens and closes it: there is no script. */
export function Term({ means, children }: { means: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className={styles.term}>
      <button type="button" popoverTarget={id}>
        {children}
      </button>
      <span popover="auto" id={id} className={styles.meaning}>
        {means}
      </span>
    </span>
  );
}
