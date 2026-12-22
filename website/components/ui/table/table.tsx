import type { ReactNode } from 'react';
import { Scroller } from '../scroller/scroller.tsx';
import styles from './table.module.css';

export function Table({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Scroller label={label}>
      <table className={styles.table}>{children}</table>
    </Scroller>
  );
}
