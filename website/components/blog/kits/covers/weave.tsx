import styles from './cover.module.css';
import { type Placed, placeWords, stepped, WIDE } from './words.ts';

/** A word that broke is as many lozenges as it can hold. */
function pieces({ x, width }: Placed): string {
  const count = Math.max(2, Math.floor(width / 90));
  const each = (width - (count - 1) * 8) / count;
  const starts = Array.from({ length: count }, (_, at) => x + at * (each + 8));
  return starts.map((x) => stepped({ x, y: 60, width: each, height: 80 }, 8)).join('');
}

/** One lozenge for each word, on its band. */
export function WeaveCover({ title }: { title: string }) {
  const starts = Array.from({ length: WIDE / 32 }, (_, at) => at * 32);
  const teeth = starts.map((x) => stepped({ x, y: 0, width: 32, height: 24 }, 8)).join('');
  return (
    <>
      <path className={styles.soft} d={teeth} transform="translate(0 12)" />
      <path className={styles.soft} d={teeth} transform="translate(0 164)" />
      {placeWords(title, 24, 16).map((word) => (
        <path
          key={word.key}
          className={word.odd ? styles.breach : styles.thread}
          d={
            word.odd
              ? pieces(word)
              : stepped({ x: word.x, y: 60, width: word.width, height: 80 }, 8)
          }
        />
      ))}
    </>
  );
}
