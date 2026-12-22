import { type ReactNode, useId } from 'react';
import { partsOf } from '../parts.ts';
import styles from './quiz.module.css';

/** One question. Each answer says why it is right or wrong as soon as it is chosen. */
export function Quiz({ question, children }: { question: string; children: ReactNode }) {
  const name = useId();
  return (
    <fieldset className={styles.quiz} data-block="quiz">
      <legend>{question}</legend>
      {partsOf(children).map(({ key, right, why, children: answer }) => (
        <div key={key} className={styles.option}>
          <label>
            <input type="radio" name={name} />
            <span>{answer}</span>
          </label>
          <div role="status">
            <p className={right ? styles.right : styles.wrong}>
              <strong>{right ? 'Right.' : 'No.'}</strong> {why}
            </p>
          </div>
        </div>
      ))}
    </fieldset>
  );
}
