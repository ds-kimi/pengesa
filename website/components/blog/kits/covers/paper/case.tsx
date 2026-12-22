import styles from '../cover.module.css';
import { placeWords, WIDE } from '../words.ts';

/** A typed page where every word is struck out but one. */
export function CaseCover({ title }: { title: string }) {
  return [28, 84, 140].map((y, line) => (
    <g key={y} transform={`translate(${-190 * line} 0)`}>
      {placeWords(title, 17, 16, WIDE + 190 * line).map(({ key, x, width, odd }) =>
        odd && line === 1 ? (
          <path
            key={key}
            className={styles.breachLine}
            d={`M${x} ${y + 1}h${width}v34h${-width}Z`}
          />
        ) : (
          <path key={key} className={styles.ink} d={`M${x} ${y}h${width}v36h${-width}Z`} />
        ),
      )}
    </g>
  ));
}
