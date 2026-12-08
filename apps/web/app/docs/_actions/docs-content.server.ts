'use server';

import { getDocBySlug } from '@/app/docs/_lib/docs';
import {
  loadDocsMarkdownForSlug,
  type DocsContentPayload,
} from '@/app/docs/_lib/load-docs-markdown';

export type { DocsContentPayload };

export async function loadDocMarkdown(
  slug: string
): Promise<DocsContentPayload | null> {
  return loadDocsMarkdownForSlug(slug, getDocBySlug);
}
