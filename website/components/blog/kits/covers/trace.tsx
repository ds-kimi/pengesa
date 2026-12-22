import styles from './cover.module.css';
import { placeWords, WIDE } from './words.ts';

const FROM = 40;
const TO = 160;

/** One packet for each word, from one machine to the other, and its answer. */
export function TraceCover({ title }: { title: string }) {
  return (
    <>
      <path className={styles.line} d={`M0 ${FROM}H${WIDE}M0 ${TO}H${WIDE}`} strokeWidth="3" />
      {placeWords(title, 11, 24).map(({ key, x, width, odd }) => (
        <g key={key}>
          <path
            className={odd ? styles.breach : styles.thread}
            d={`M${x} ${FROM}h${width}l${odd ? 24 : 48} ${odd ? 60 : 120}h${-width}Z`}
          />
          {odd ? (
            <path className={styles.breachLine} d={`M${x + 8} ${FROM + 76}h${width + 32}`} />
          ) : null}
        </g>
      ))}
    </>
  );
}
