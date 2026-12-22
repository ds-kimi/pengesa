import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Contents, Neighbours, Pages } from '../../../components/docs/around.tsx';
import { renderDoc } from '../../../components/docs/content.tsx';
import styles from '../../../components/docs/docs.module.css';
import prose from '../../../components/docs/prose.module.css';
import { Breadcrumbs } from '../../../components/site/trail/breadcrumbs.tsx';
import { CopyPage } from '../../../components/ui/button/copy-page.tsx';
import { type DocPage, docPages, pageAt, parentsOf } from '../../../lib/docs/pages.ts';
import { editOnGitHub } from '../../../lib/site.ts';

interface Props {
  params: Promise<{ slug?: string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return docPages.map(({ path }) => ({ slug: path.split('/').slice(2) }));
}

async function asked({ params }: Props): Promise<DocPage> {
  const { slug = [] } = await params;
  return pageAt(['/docs', ...slug].join('/')) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { path, label, description } = await asked(props);
  return {
    title: path === '/docs' ? 'Documentation' : label,
    description,
    alternates: { canonical: path, types: { 'text/markdown': `${path}.md` } },
  };
}

function trailOf(page: DocPage) {
  const docs = [...parentsOf(page), page];
  return docs.map((one) => (one.path === '/docs' ? { ...one, label: 'Docs' } : one));
}

export default async function Doc(props: Props) {
  const page = await asked(props);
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
