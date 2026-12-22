import type { Metadata } from 'next';
import { parentsOf } from '../../../lib/docs/around.ts';
import type { DocPage } from '../../../lib/docs/pages.ts';
import { editOnGitHub } from '../../../lib/site.ts';
import { Breadcrumbs } from '../../site/trail/breadcrumbs.tsx';
import { CopyPage } from '../../ui/button/copy-page.tsx';
import { renderDoc } from '../content.tsx';
import styles from '../docs.module.css';
import prose from '../prose.module.css';
import { Contents, Neighbours, Pages } from './around.tsx';

function trailOf(page: DocPage) {
  const docs = [...parentsOf(page), page];
  return docs.map((one) => (one.path === '/docs' ? { ...one, label: 'Docs' } : one));
}

export async function docMetadata(page: DocPage): Promise<Metadata> {
  const { path, description } = page;
  const { title } = await renderDoc(page);
  return {
    title: path === '/docs' ? 'Documentation' : title,
    description,
    alternates: { canonical: path, types: { 'text/markdown': `${path}.md` } },
  };
}

export async function DocArticle({ page }: { page: DocPage }) {
  const { title, headings, body } = await renderDoc(page);
  return (
    <div className={styles.layout}>
      <Pages page={page} />
      <Contents headings={headings} />
      <article className={styles.article}>
        <Breadcrumbs trail={trailOf(page)} />
        <h1>{title}</h1>
        <div className={styles.actions}>
          <CopyPage address={`${page.path}.md`} />
          <a href={editOnGitHub(page.file)}>Edit on GitHub</a>
        </div>
        <div className={prose.prose}>{body}</div>
        <Neighbours page={page} />
      </article>
    </div>
  );
}
