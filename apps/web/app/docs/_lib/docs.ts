import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getUserRole } from '@/lib/auth';
import {
  buildDocsSectionGroups,
  type DocsIndexEntry,
  withDocsAudienceDefaults,
} from '@/lib/docs/docs-shared';
import { filterDocsForViewer } from '@/lib/docs/docs-role-filter';
import { isDocsDevMode } from '@/lib/docs/docs-visibility.server';
import { readDocsMarkdownBySlug } from '@/lib/docs/docs-markdown-file';

export { docHref } from '@/lib/docs/docs-shared';

const CONTENT_ROOT = path.join(process.cwd(), 'content');
const INDEX_PATH = path.join(CONTENT_ROOT, 'docs-index.json');
const DOCS_ROOT = path.join(CONTENT_ROOT, 'docs');

function readDocsIndexRaw(): DocsIndexEntry[] {
  if (!existsSync(INDEX_PATH)) {
    return [];
  }

  const raw = readFileSync(INDEX_PATH, 'utf8');
  return withDocsAudienceDefaults(JSON.parse(raw) as DocsIndexEntry[]);
}

/**
 * Engineering Docs surface — available only outside production.
 * Production callers must 404 before rendering; these loaders return empty.
 */
async function getVisibleDocsIndexForUser(): Promise<DocsIndexEntry[]> {
  if (!isDocsDevMode()) {
    return [];
  }

  return filterDocsForViewer(readDocsIndexRaw(), {
    includeDevDocs: true,
    userRole: await getUserRole(),
  });
}

export async function getDocsIndex(): Promise<DocsIndexEntry[]> {
  return getVisibleDocsIndexForUser();
}

export async function getDocsSections() {
  if (!isDocsDevMode()) {
    return [];
  }

  return buildDocsSectionGroups(await getVisibleDocsIndexForUser(), true);
}

export async function getDocBySlug(
  slugParts: readonly string[]
): Promise<{ entry: DocsIndexEntry; markdown: string } | null> {
  if (!isDocsDevMode()) {
    return null;
  }

  return readDocsMarkdownBySlug(
    await getVisibleDocsIndexForUser(),
    DOCS_ROOT,
    slugParts
  );
}

export function getDocsShellDescription(): string {
  return 'Engineering documentation for Alice (local / development only).';
}

/** Raw index for Help / other surfaces that need the full synced catalog. */
export function readSyncedDocsIndexRaw(): DocsIndexEntry[] {
  return readDocsIndexRaw();
}

export function getSyncedDocsRoot(): string {
  return DOCS_ROOT;
}
