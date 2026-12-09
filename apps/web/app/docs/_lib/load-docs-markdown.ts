/* eslint-disable no-unused-vars -- callback param names in loader types */
import { slugStringToParts } from '@/lib/docs/docs-markdown-file';
import type { DocsIndexEntry } from '@/lib/docs/docs-shared';

export { slugStringToParts } from '@/lib/docs/docs-markdown-file';

type DocsBySlugResult = {
  readonly entry: DocsIndexEntry;
  readonly markdown: string;
};

type DocsBySlugLoader = (
  slugParts: readonly string[]
) => Promise<DocsBySlugResult | null>;

export type DocsContentPayload = {
  readonly entry: DocsIndexEntry;
  readonly markdown: string;
};

/**
 * Shared loader used by Help/Docs server actions (trim slug → parts → getBySlug).
 */
export async function loadDocsMarkdownForSlug(
  slug: string,
  getBySlug: DocsBySlugLoader
): Promise<DocsContentPayload | null> {
  const parts = slugStringToParts(slug);
  if (!parts) {
    return null;
  }

  const doc = await getBySlug(parts);
  if (!doc) {
    return null;
  }

  return { entry: doc.entry, markdown: doc.markdown };
}
