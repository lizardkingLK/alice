import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsArticle } from '@/app/docs/_components/docs-article';
import { HelpPageFrame } from '@/app/help/_components/help-page-frame';
import { getHelpBySlug, getHelpSections, helpHref } from '@/app/help/_lib/help';
import {
  buildDocsSlugMetadata,
  resolveDocsSlugPage,
} from '@/app/docs/_lib/resolve-docs-slug-page';

export const dynamic = 'force-dynamic';

type HelpSlugPageProps = {
  readonly params: Promise<{ slug: string[] }>;
};

export async function generateMetadata({
  params,
}: HelpSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  return buildDocsSlugMetadata({
    slugParts: slug,
    productLabel: 'Help',
    getBySlug: getHelpBySlug,
  });
}

export default async function HelpSlugPage({ params }: HelpSlugPageProps) {
  const { slug } = await params;
  const resolved = await resolveDocsSlugPage({
    slugParts: slug,
    getBySlug: getHelpBySlug,
    getSections: getHelpSections,
  });
  if (!resolved) {
    notFound();
  }

  const { doc, previous, next } = resolved;

  return (
    <HelpPageFrame
      breadcrumbOverrides={[
        { label: 'Help', url: '/help' },
        {
          label: doc.entry.title,
          url: helpHref(doc.entry.slug),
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
        basePath="/help"
      />
    </HelpPageFrame>
  );
}
