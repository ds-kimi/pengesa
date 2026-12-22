import { answer } from '../../lib/check/answer.ts';
import { examples } from '../../lib/check/examples.ts';
import { chartClass, Query } from '../ui/query/query.tsx';
import styles from './home.module.css';

const shown = ['A name', 'A sentence'].flatMap(
  (name) => examples.find((example) => example.name === name) ?? [],
);

/** The same drawing as the live check, for two values that look like attacks and are not. */
export function Ordinary() {
  return (
    <section className={styles.ordinary}>
      <div className={styles.text}>
        <h2>O’Brien is a name, not an attack</h2>
        <p>
          A filter in front of an app sees a quote or the word <code>drop</code> and has to guess.
          pengesa reads the query itself, the way your database does. Once your app has escaped it,
          or sent it as a parameter, a value may hold anything: it is still one value.
        </p>
      </div>
      <div className={`${chartClass} ${styles.pair}`}>
        {shown.map((example) => (
          <Query key={example.name} lines={answer(example.value, example).lines.slice(1)} />
        ))}
      </div>
    </section>
  );
}
