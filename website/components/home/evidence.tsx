import { limits, measures } from '../../content/home.ts';
import { fileOnGitHub } from '../../lib/site.ts';
import styles from './home.module.css';

export function Measured() {
  return (
    <section className={styles.section}>
      <h2>What was measured, misses included</h2>
      <dl className={styles.measures}>
        {measures.map(({ question, answer, source }) => (
          <div key={question}>
            <dt>{question}</dt>
            <dd>
              {answer} <a href={fileOnGitHub(source)}>{source}</a>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Limits() {
  return (
    <section className={`${styles.section} ${styles.limits}`}>
      <div className={styles.text}>
        <h2>What it does not do</h2>
        <p>
          A security tool that hides its gaps makes you less safe.{' '}
          <a href={fileOnGitHub('docs/limits.md')}>Every known limit</a> is written down, one case
          at a time.
        </p>
      </div>
      <ul>
        {limits.map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </section>
  );
}
