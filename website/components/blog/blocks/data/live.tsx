import { answer } from '../../../../lib/check/answer.ts';
import type { Dialect, Way } from '../../../../lib/check/types.ts';
import styles from './data.module.css';
import { LaterCheck } from './later.tsx';

interface LiveProps {
  value: string;
  way?: Way;
  dialect?: Dialect;
}

/** The live check of the home page, at the width of the text. */
export function LiveCheck({ value, way = 'pasted', dialect = 'postgres' }: LiveProps) {
  const start = { value, way, dialect };
  return (
    <div className={styles.live} data-block="live">
      <LaterCheck start={start} still={answer(value, start)} />
    </div>
  );
}
