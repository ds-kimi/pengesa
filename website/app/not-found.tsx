import type { Metadata } from 'next';
import styles from '../components/docs/lost.module.css';
import { headerPages, projectPages } from '../lib/navigation.ts';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

const known = [
  { href: '/docs/quick-start', label: 'Install pengesa' },
  { href: '/docs/rules', label: 'Find a rule you saw in a log' },
  ...headerPages,
  ...projectPages.slice(0, 1),
];

export default function NotFound() {
  return (
    <div className={styles.lost}>
      <h1>There is no page here</h1>
      <p>
        The address may be mistyped, or the page has moved. Press <kbd>/</kbd> to search, or start
        from one of these.
      </p>
      <ul>
        {known.map(({ href, label }) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
