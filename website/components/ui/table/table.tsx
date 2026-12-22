import type { ComponentProps, ReactNode } from 'react';
import { Scroller } from '../scroller/scroller.tsx';
import styles from './table.module.css';

export function Table({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Scroller label={label}>
      <table className={styles.table}>{children}</table>
    </Scroller>
  );
}

/** The corner of a table names nothing, so it is not announced as a heading. */
export function HeadCell({ children, ...cell }: ComponentProps<'th'>) {
  return children ? <th {...cell}>{children}</th> : <td {...cell} />;
}
