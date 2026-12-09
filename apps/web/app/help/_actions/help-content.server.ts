'use server';

import { getHelpBySlug } from '@/app/help/_lib/help';
import {
  loadDocsMarkdownForSlug,
  type DocsContentPayload,
} from '@/app/docs/_lib/load-docs-markdown';

export type HelpContentPayload = DocsContentPayload;

export async function loadHelpMarkdown(
  slug: string
): Promise<HelpContentPayload | null> {
  return loadDocsMarkdownForSlug(slug, getHelpBySlug);
}
