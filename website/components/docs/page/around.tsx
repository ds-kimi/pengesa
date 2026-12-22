import { groupsBeside, neighboursOf } from '../../../lib/docs/around.ts';
import type { DocPage } from '../../../lib/docs/pages.ts';
import type { Heading } from '../../../lib/markdown/headings.ts';
import styles from '../docs.module.css';
import { Panel } from '../panel.tsx';

export function Pages({ page }: { page: DocPage }) {
  return (
    <Panel name="All pages" className={styles.pages}>
      {groupsBeside(page).map((group) => (
        <section key={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.pages.map((other) => (
              <li key={other.path}>
                <a href={other.path} aria-current={other === page ? 'page' : undefined}>
                  {other.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Panel>
  );
}

export function Contents({ headings }: { headings: Heading[] }) {
  const main = headings.filter(({ depth }) => depth === 2);
  if (main.length < 2) return null;
  return (
    <Panel name="On this page" className={styles.contents}>
      <h2>On this page</h2>
      <ul>
        {main.map((heading) => (
          <li key={heading.id}>
            <a href={`#${heading.id}`}>{heading.text}</a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function Neighbours({ page }: { page: DocPage }) {
  const { previous, next } = neighboursOf(page);
  return (
    <nav aria-label="Previous and next page" className={styles.neighbours}>
      {previous ? (
        <a href={previous.path} rel="prev">
          <span>Previous</span> {previous.label}
        </a>
      ) : null}
      {next ? (
        <a href={next.path} rel="next">
          <span>Next</span> {next.label}
        </a>
      ) : null}
    </nav>
  );
}
