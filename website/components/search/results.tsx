import type { Hit } from '../../lib/search/types.ts';
import styles from './search.module.css';

function Extract({ pieces }: { pieces: string[] }) {
  const keyed = pieces.map((text, at) => ({ text, key: at, asked: at % 2 === 1 }));
  return (
    <span className={styles.extract}>
      {keyed.map(({ text, key, asked }) => (asked ? <mark key={key}>{text}</mark> : text))}
    </span>
  );
}

export function Results({ hits, onPick }: { hits: Hit[]; onPick: () => void }) {
  return (
    <ul className={styles.results}>
      {hits.map(({ entry, extract }) => (
        <li key={entry.href}>
          <a href={entry.href} onClick={onPick}>
            <span className={styles.place}>
              {entry.heading || entry.page}
              {entry.heading ? <small>{entry.page}</small> : null}
            </span>
            <Extract pieces={extract} />
          </a>
        </li>
      ))}
    </ul>
  );
}
