import styles from './cover.module.css';
import { placeWords, stepped } from './words.ts';

/** One gate for each word, as wide as the word is long. The door of one is shut. */
export function GateCover({ title }: { title: string }) {
  return placeWords(title, 16, 88).map(({ key, x, width: letters, odd }) => {
    const width = letters + 72;
    return (
      <g key={key} transform={`translate(${x - 72} 0)`}>
        <path className={styles.ink} d={stepped({ x: 0, y: 24, width, height: 240 }, 12, 3)} />
        <path className={odd ? styles.breach : styles.page} d={`M36 200V84h${width - 72}V200Z`} />
      </g>
    );
  });
}
