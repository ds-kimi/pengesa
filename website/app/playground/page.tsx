import type { Metadata } from 'next';
import { Check } from '../../components/check/check.tsx';
import { showEveryRow } from '../../lib/check/examples.ts';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Playground',
  description: 'Type a value, see the query it makes, and see where it stops being a value.',
  alternates: { canonical: '/playground' },
};

export default function Playground() {
  return (
    <>
      <div className={styles.head}>
        <h1>See where a value becomes code</h1>
      </div>
      <Check start={showEveryRow} />
    </>
  );
}
