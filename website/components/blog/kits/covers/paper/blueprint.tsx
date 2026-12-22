import styles from '../cover.module.css';
import { placeWords, WIDE } from '../words.ts';

const COURSES = [64, 96, 128, 160];

/** A wall in elevation: one stone for each word, with the size of each one above. */
export function BlueprintCover({ title }: { title: string }) {
  const top = placeWords(title, 20, 0);
  const ticks = top.map(({ x }) => `M${x - 6} 38l12 -12`).join('');
  return (
    <>
      <path className={styles.line} d={`M0 32H${WIDE}${ticks}`} />
      {COURSES.map((y, course) => (
        <g key={y} transform={`translate(${-70 * course} 0)`}>
          {placeWords(title, 20, 0, WIDE + 70 * course).map(({ key, x, width, odd }) => (
            <path
              key={key}
              className={odd && course === 0 ? styles.breach : styles.line}
              d={`M${x} ${y}h${width}v32h${-width}Z`}
            />
          ))}
        </g>
      ))}
    </>
  );
}
