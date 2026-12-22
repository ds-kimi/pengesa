import type { Metadata } from 'next';
import { ControlSamples } from '../../components/design/controls.tsx';
import { QuerySamples } from '../../components/design/queries.tsx';
import { ReadingSamples } from '../../components/design/reading.tsx';
import styles from './design.module.css';

export const metadata: Metadata = { title: 'Design', robots: { index: false } };

/** Every part of the design in every state. It exists in `pnpm dev` only. */
export default function Design() {
  return (
    <div className={styles.page}>
      <h1>Every part, every state</h1>
      <QuerySamples />
      <ControlSamples />
      <ReadingSamples />
    </div>
  );
}
