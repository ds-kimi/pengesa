import { detector, proof } from '../../content/home.ts';
import { fileOnGitHub } from '../../lib/site.ts';
import { CodeBlock } from '../ui/code/code-block.tsx';
import styles from './home.module.css';

export function Forge() {
  return (
    <section className={styles.section}>
      <div className={styles.text}>
        <h2>The rules only your app has</h2>
        <p>
          Ann opens invoice 2, and it belongs to Bob. The query is correct, so no general rule sees
          anything. You know the rule: an invoice is read by the person it was sent to.
        </p>
        <p>
          <code>npx pengesa forge map</code> lists the routes with no check in sight. You or your
          coding agent write the rule. <code>forge check</code> keeps it only when its cases prove
          that it catches the attack and lets normal use through.
        </p>
        <p>
          The fix is still in your code: add the owner to the query. The rule then watches that it
          stays there. <a href={fileOnGitHub('docs/guides/forge.md')}>Follow it once</a>, in about
          ten minutes.
        </p>
      </div>
      <div className={styles.codes}>
        <CodeBlock name="pengesa/detectors/invoice-owner.js" text={detector} />
        <CodeBlock name="The proof" text={proof} />
      </div>
    </section>
  );
}
