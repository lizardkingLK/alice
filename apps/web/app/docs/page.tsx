import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  DocsPageFrame,
  DOCS_ROBOTS,
} from '@/app/docs/_components/docs-page-frame';
import { DocsSectionIndex } from '@/app/docs/_components/docs-section-index';
import {
  docHref,
  getDocsSections,
  getDocsShellDescription,
} from '@/app/docs/_lib/docs';
import { isDocsDevMode } from '@/lib/docs/docs-visibility.server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Docs',
  robots: DOCS_ROBOTS,
};

export default async function DocsPage() {
  if (!isDocsDevMode()) {
    notFound();
  }

  const sections = await getDocsSections();

  return (
    <DocsPageFrame>
      <DocsSectionIndex
        title="Documentation"
        intro="Browse guides and feature docs, or press"
        description={getDocsShellDescription()}
        sections={sections}
        hrefForSlug={docHref}
      />
    </DocsPageFrame>
  );
}
