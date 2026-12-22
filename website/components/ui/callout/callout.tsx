import type { ReactNode } from 'react';
import styles from './callout.module.css';

const TITLES = { note: 'Note', caution: 'Careful', limit: 'What it misses' } as const;

interface CalloutProps {
  kind?: keyof typeof TITLES;
  title?: string;
  children: ReactNode;
}

/** The kind is said in words by the title: the colour only repeats it. */
export function Callout({ kind = 'note', title, children }: CalloutProps) {
  return (
    <aside className={`stepped ${styles.callout} ${styles[kind]}`} data-block="callout">
      <p className={styles.title}>{title ?? TITLES[kind]}</p>
      <div>{children}</div>
    </aside>
  );
}
