import { parentsOf } from '../../../lib/docs/around.ts';
import type { DocPage } from '../../../lib/docs/pages.ts';
import { docChanged } from '../../../lib/seo/dates.ts';
import { editOnGitHub } from '../../../lib/site.ts';
import { Day } from '../../blog/post/facts.tsx';
import { Breadcrumbs } from '../../site/trail/breadcrumbs.tsx';
import { PageData } from '../../site/trail/structured.tsx';
import { CopyPage } from '../../ui/button/copy-page.tsx';
import { renderDoc } from '../content.tsx';
import styles from '../docs.module.css';
import prose from '../prose.module.css';
import { Contents, Neighbours, Pages } from './around.tsx';

function trailOf(page: DocPage) {
  const docs = [...parentsOf(page), page];
  return docs.map((one) => (one.path === '/docs' ? { ...one, label: 'Docs' } : one));
}

export async function DocArticle({ page }: { page: DocPage }) {
  const { title, headings, body } = await renderDoc(page);
  const changed = docChanged(page);
  return (
    <div className={styles.layout}>
      <Pages page={page} />
      <Contents headings={headings} />
      <article className={styles.article}>
        <Breadcrumbs trail={trailOf(page)} />
        <PageData path={page.path} />
        <h1>{title}</h1>
        <div className={styles.actions}>
          <CopyPage address={`${page.path}.md`} />
          <a href={editOnGitHub(page.file)}>Edit on GitHub</a>
          {changed ? (
            <span>
              Updated <Day day={changed} />
            </span>
          ) : null}
        </div>
        <div className={prose.prose}>{body}</div>
        <Neighbours page={page} />
      </article>
    </div>
  );
}
