import { agentPrompt, install } from '../../content/home.ts';
import { whereIs } from '../../lib/docs/pages.ts';
import { site } from '../../lib/site.ts';
import { ButtonLink } from '../ui/button/button.tsx';
import { CodeBlock } from '../ui/code/code-block.tsx';
import styles from './home.module.css';

export function Start() {
  return (
    <section className={styles.section}>
      <div className={styles.text}>
        <h2>Start by watching</h2>
        <p>
          pengesa starts in monitor mode: it reports, and blocks nothing until you say so. If it
          fails, the request goes through and you get the error. There is no account, no telemetry
          and no dependency.
        </p>
        <p>
          When the reports look right,{' '}
          <a href={whereIs('docs/guides/monitor-to-block.md')}>go from monitor to block</a>, one
          rule at a time.
        </p>
        <ButtonLink href={site.repository}>Read the code on GitHub</ButtonLink>
      </div>
      <div className={styles.codes}>
        <CodeBlock name="Terminal, in your app" text={install} />
        <div className={styles.prompt}>
          <CodeBlock name="Or tell your coding agent" text={agentPrompt} />
        </div>
      </div>
    </section>
  );
}
