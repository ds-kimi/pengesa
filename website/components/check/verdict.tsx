import type { Answer } from '../../lib/check/types.ts';
import styles from './check.module.css';

/** Read out when it changes. The words of the detector change at each key, so they are not. */
export function Verdict({ result, failed }: { result: Answer; failed: boolean }) {
  if (failed) {
    return (
      <div className={styles.verdict} role="status">
        <p className={styles.passes}>The detector did not load</p>
        <p>The connection may be down. Click in the field to try again.</p>
      </div>
    );
  }
  return (
    <div className={styles.verdict}>
      <div role="status" className={styles.said}>
        <p className={result.reported ? styles.reported : styles.passes}>{result.headline}</p>
        <p>{result.detail}</p>
      </div>
      {result.reason ? (
        <p className={styles.reason}>
          Reason given by pengesa: <code>{result.reason}</code>
        </p>
      ) : null}
      <noscript>
        <p>This is the answer for the value above. Typing another one needs JavaScript.</p>
      </noscript>
    </div>
  );
}
