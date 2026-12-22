import { type ReactNode, useId } from 'react';
import styles from './figure.module.css';

interface Point {
  x: number;
  y: number;
  text: string;
}

interface FigureProps {
  caption: string;
  /** Places of the picture, in hundredths of its width and height, and what is there. */
  points?: Point[];
  children: ReactNode;
}

function Points({ id, points }: { id: string; points: Point[] }) {
  if (!points.length) return null;
  return (
    <ol className={styles.points}>
      {points.map(({ text }, at) => (
        <li key={text}>
          <label>
            <input type="radio" name={id} id={`${id}${at}`} />
            <span>{text}</span>
          </label>
        </li>
      ))}
    </ol>
  );
}

/** A picture with its caption. Its points are all explained under it: choosing one marks both. */
export function Figure({ caption, points = [], children }: FigureProps) {
  const id = useId();
  return (
    <figure className={styles.figure} data-block="figure">
      <div className={styles.picture}>
        {children}
        {points.map(({ x, y, text }, at) => (
          <label
            key={text}
            htmlFor={`${id}${at}`}
            className={styles.spot}
            style={{ left: `${x}%`, top: `${y}%` }}
            aria-hidden="true"
          >
            {at + 1}
          </label>
        ))}
      </div>
      <figcaption>{caption}</figcaption>
      <Points id={id} points={points} />
    </figure>
  );
}
