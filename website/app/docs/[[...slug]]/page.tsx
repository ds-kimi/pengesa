import { notFound } from 'next/navigation';
import { DocArticle } from '../../../components/docs/page/doc-page.tsx';
import { pageAt, slugsUnder } from '../../../lib/docs/pages.ts';
import { metadataOf } from '../../../lib/seo/metadata.ts';

interface Props {
  params: Promise<{ slug?: string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return slugsUnder('/docs').map((slug) => ({ slug }));
}

async function asked({ params }: Props) {
  const { slug = [] } = await params;
  return pageAt(['/docs', ...slug].join('/')) ?? notFound();
}

export async function generateMetadata(props: Props) {
  return metadataOf((await asked(props)).path);
}

export default async function Page(props: Props) {
  return <DocArticle page={await asked(props)} />;
}
