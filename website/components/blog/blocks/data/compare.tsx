import type { ReactNode } from 'react';
import { partsOf } from '../parts.ts';
import styles from './data.module.css';

/** Two things, or three, side by side. When it is one thing that changed, use `Change`. */
export function Compare({ children }: { children: ReactNode }) {
  return (
    <div className={styles.compare} data-block="compare">
      {partsOf(children).map((side) => (
        <section key={side.key} aria-label={side.title}>
          <p className={styles.title}>{side.title}</p>
          {side.children}
        </section>
      ))}
    </div>
  );
}
