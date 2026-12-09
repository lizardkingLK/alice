/* eslint-disable no-unused-vars -- callback param names in loader types */
import type { Metadata } from 'next';
import {
  flattenDocsEntries,
  getAdjacentDocs,
  type DocsIndexEntry,
  type DocsSectionGroup,
} from '@/lib/docs/docs-shared';
import { DOCS_CONTENT_ROBOTS } from '@/lib/docs/docs-robots';

type DocsBySlugResult = {
  readonly entry: DocsIndexEntry;
  readonly markdown: string;
};

type DocsBySlugLoader = (
  slugParts: readonly string[]
) => Promise<DocsBySlugResult | null>;

type DocsSectionsLoader = () => Promise<ReadonlyArray<DocsSectionGroup>>;

export async function buildDocsSlugMetadata(options: {
  readonly slugParts: readonly string[];
  readonly productLabel: string;
  readonly getBySlug: DocsBySlugLoader;
  /** When set, skip slug lookup (e.g. Docs blocked in production). */
  readonly forceTitle?: string;
}): Promise<Metadata> {
  if (options.forceTitle) {
    return { title: options.forceTitle, robots: DOCS_CONTENT_ROBOTS };
  }

  const doc = await options.getBySlug(options.slugParts);
  return {
    title: doc
      ? `${doc.entry.title} · ${options.productLabel}`
      : options.productLabel,
    robots: DOCS_CONTENT_ROBOTS,
  };
}

export async function resolveDocsSlugPage(options: {
  readonly slugParts: readonly string[];
  readonly getBySlug: DocsBySlugLoader;
  readonly getSections: DocsSectionsLoader;
}): Promise<{
  readonly doc: DocsBySlugResult;
  readonly previous: DocsIndexEntry | null;
  readonly next: DocsIndexEntry | null;
} | null> {
  const doc = await options.getBySlug(options.slugParts);
  if (!doc) {
    return null;
  }

  const sections = await options.getSections();
  const { previous, next } = getAdjacentDocs(
    doc.entry.slug,
    flattenDocsEntries(sections)
  );

  return { doc, previous, next };
}
