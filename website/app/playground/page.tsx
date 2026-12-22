import type { Metadata } from 'next';
import { Check } from '../../components/check/check.tsx';
import { ButtonLink } from '../../components/ui/button/button.tsx';
import { showEveryRow } from '../../lib/check/examples.ts';
import { whereIs } from '../../lib/docs/pages.ts';
import { site } from '../../lib/site.ts';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Playground',
  description:
    'Type a value, see the SQL query it makes on Postgres, MySQL or SQLite, and see where it stops being a value.',
  alternates: { canonical: '/playground' },
};

export default function Playground() {
  return (
    <>
      <div className={styles.head}>
        <h1>See where a value becomes code</h1>
        <p>
          This runs the SQL detector of the pengesa package on a small shop. Try to get past it.
        </p>
      </div>
      <Check start={showEveryRow} shares />
      <section className={styles.after}>
        <h2>You got past it?</h2>
        <p>
          First look in <a href={whereIs('docs/limits.md')}>the known limits</a> and{' '}
          <a href={whereIs('docs/bypass-log.md')}>the log of every attempt so far</a>. If it is new,
          report it in private. Each one that worked is written down, with its fix.
        </p>
        <ButtonLink href={`${site.repository}/security/policy`}>Report a bypass</ButtonLink>
      </section>
    </>
  );
}
