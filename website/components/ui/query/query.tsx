import type { CSSProperties } from 'react';
import { type Part, placeParts } from './parts.ts';
import styles from './query.module.css';

/** Text the application wrote and the database no longer reads. */
function Lost({ text }: { text: string }) {
  return <span className={styles.lost}>{text}</span>;
}

function Piece({ part, level, start }: { part: Part; level: number; start: number }) {
  const place = { '--level': level, '--at': start } as CSSProperties;
  return (
    <span className={`stepped ${styles.piece} ${styles[part.as ?? 'value']}`} style={place}>
      {part.text}
      {part.label ? <small>{part.label}</small> : null}
    </span>
  );
}

/** A query on its chart, one character to a cell, one line for each clause. */
export function Query({ lines }: { lines: Part[][] }) {
  return (
    <p className={styles.query}>
      {placeParts(lines).map((line) => (
        <span
          className={styles.line}
          key={line.start}
          style={{ '--labels': line.labels } as CSSProperties}
        >
          {line.parts.map(({ start, level, part }) => {
            if (!part.as) return part.text;
            if (part.as === 'lost') return <Lost key={start} text={part.text} />;
            return <Piece key={start} part={part} level={level} start={start} />;
          })}
        </span>
      ))}
    </p>
  );
}

export const chartClass = styles.chart;
