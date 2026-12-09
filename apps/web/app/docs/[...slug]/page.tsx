import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsArticle } from '@/app/docs/_components/docs-article';
import { DocsPageFrame } from '@/app/docs/_components/docs-page-frame';
import { docHref, getDocBySlug, getDocsSections } from '@/app/docs/_lib/docs';
import {
  buildDocsSlugMetadata,
  resolveDocsSlugPage,
} from '@/app/docs/_lib/resolve-docs-slug-page';
import { isDocsDevMode } from '@/lib/docs/docs-visibility.server';

export const dynamic = 'force-dynamic';

type DocsSlugPageProps = {
  readonly params: Promise<{ slug: string[] }>;
};

export async function generateMetadata({
  params,
}: DocsSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  return buildDocsSlugMetadata({
    slugParts: slug,
    productLabel: 'Docs',
    getBySlug: getDocBySlug,
    forceTitle: isDocsDevMode() ? undefined : 'Docs',
  });
}

export default async function DocsSlugPage({ params }: DocsSlugPageProps) {
  if (!isDocsDevMode()) {
    notFound();
  }

  const { slug } = await params;
  const resolved = await resolveDocsSlugPage({
    slugParts: slug,
    getBySlug: getDocBySlug,
    getSections: getDocsSections,
  });
  if (!resolved) {
    notFound();
  }

  const { doc, previous, next } = resolved;

  return (
    <DocsPageFrame
      breadcrumbOverrides={[
        { label: 'Docs', url: '/docs' },
        {
          label: doc.entry.title,
          url: docHref(doc.entry.slug),
        },
      ]}
      breadcrumbAsTrail
    >
      <DocsArticle
        title={doc.entry.title}
        section={doc.entry.section}
        slug={doc.entry.slug}
        path={doc.entry.path}
        markdown={doc.markdown}
        previous={previous}
        next={next}
        basePath="/docs"
      />
    </DocsPageFrame>
  );
}
