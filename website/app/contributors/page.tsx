import type { Metadata } from 'next';
import { Breadcrumbs } from '../../components/site/trail/breadcrumbs.tsx';
import { readAuthors } from '../../lib/blog/authors.ts';
import { shownPosts } from '../../lib/blog/posts.ts';
import { readPeople } from '../../lib/history/people.ts';
import { fileOnGitHub } from '../../lib/site.ts';
import styles from '../plain.module.css';

export const metadata: Metadata = {
  title: 'Contributors',
  description:
    'The people who wrote the code, the documentation and the articles of pengesa, and how to join them.',
  alternates: { canonical: '/contributors' },
};

export default function Contributors() {
  const writing = new Set(shownPosts().map(({ author }) => author));
  const people = readPeople(readAuthors(), writing);
  return (
    <div className={styles.page}>
      <Breadcrumbs trail={[{ path: '/contributors', label: 'Contributors' }]} />
      <h1>Contributors</h1>
      <p>Everybody in the history of the repository, and the authors of the articles.</p>
      <ul>
        {people.map(({ name, github }) => (
          <li key={github ?? name}>
            {github ? <a href={`https://github.com/${github}`}>{name}</a> : name}
            {writing.has(github ?? '') ? <a href={`/blog/authors/${github}`}>Articles</a> : null}
          </li>
        ))}
      </ul>
      <h2>Join them</h2>
      <p>
        A request that pengesa gets wrong, attack or not, is the most useful thing to send. The{' '}
        <a href={fileOnGitHub('CONTRIBUTING.md')}>guide to contribute</a> says how, and{' '}
        <a href={fileOnGitHub('website/content/CONTRIBUTING.md')}>another one</a> is for articles.
      </p>
    </div>
  );
}
