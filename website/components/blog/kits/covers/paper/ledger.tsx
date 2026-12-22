import styles from '../cover.module.css';
import { placeWords, WIDE } from '../words.ts';

const GAP = 12;

/** Strokes in fives, the way things are counted by hand. */
function tally(letters: number, y: number): string {
  return Array.from({ length: letters }, (_, at) => {
    const start = Math.floor(at / 5) * 6 * GAP;
    return at % 5 === 4 ? `M${start - 8} ${y + 30}l52 -26` : `M${start + (at % 5) * GAP} ${y}v34`;
  }).join('');
}

/** The letters of each word, counted. */
export function LedgerCover({ title }: { title: string }) {
  return [22, 72, 122].map((y, line) => (
    <g key={y}>
      <path className={styles.rule} d={`M0 ${y + 42}H${WIDE}`} />
      {placeWords(title, 14, 44, WIDE + 260 * line).map(({ key, x, letters, odd }) => (
        <path
          key={key}
          className={odd && line === 0 ? styles.breachLine : styles.threadLine}
          transform={`translate(${x - 260 * line} 0)`}
          d={tally(letters, y)}
        />
      ))}
    </g>
  ));
}
