import type { ReactNode } from 'react';
import { Drawn } from '../drawn.tsx';
import styles from './lists.module.css';

/** Around a numbered list, when the order matters. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    <div className={styles.steps} data-block="steps">
      {children}
    </div>
  );
}

/** Around a list whose items start with their date, in bold. */
export function Timeline({ children }: { children: ReactNode }) {
  return <Drawn className={styles.timeline}>{children}</Drawn>;
}
