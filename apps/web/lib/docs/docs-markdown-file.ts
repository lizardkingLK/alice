import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DocsIndexEntry } from './docs-shared';

/**
 * Resolve a visible index entry by slug and read its markdown from disk.
 * Callers pass an already-filtered index (Help role filter or Docs visibility).
 */
export function readDocsMarkdownBySlug(
  entries: readonly DocsIndexEntry[],
  docsRoot: string,
  slugParts: readonly string[]
): { entry: DocsIndexEntry; markdown: string } | null {
  const slug = slugParts.length === 0 ? 'index' : slugParts.join('/');
  const entry = entries.find((item) => item.slug === slug);
  if (!entry) {
    return null;
  }

  const filePath = path.join(docsRoot, entry.path);
  if (!existsSync(filePath)) {
    return null;
  }

  return {
    entry,
    markdown: readFileSync(filePath, 'utf8'),
  };
}

/**
 * Parse a content slug string into path segments for {@link readDocsMarkdownBySlug}.
 */
export function slugStringToParts(slug: string): string[] | null {
  const trimmed = slug.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed === 'index' ? [] : trimmed.split('/');
}
