import { getUserRole } from '@/lib/auth';
import {
  buildDocsSectionGroups,
  type DocsIndexEntry,
} from '@/lib/docs/docs-shared';
import { filterDocsForViewer } from '@/lib/docs/docs-role-filter';
import { readDocsMarkdownBySlug } from '@/lib/docs/docs-markdown-file';
import {
  getSyncedDocsRoot,
  readSyncedDocsIndexRaw,
} from '@/app/docs/_lib/docs';

export { helpHref } from '@/lib/docs/docs-shared';

/**
 * Role-filtered Help index (published user-guide pages only).
 * Available in every environment — never includes engineering Docs.
 */
async function getVisibleHelpIndexForUser(): Promise<DocsIndexEntry[]> {
  return filterDocsForViewer(readSyncedDocsIndexRaw(), {
    includeDevDocs: false,
    userRole: await getUserRole(),
  });
}

export async function getHelpIndex(): Promise<DocsIndexEntry[]> {
  return getVisibleHelpIndexForUser();
}

export async function getHelpSections() {
  return buildDocsSectionGroups(await getVisibleHelpIndexForUser(), false);
}

export async function getHelpBySlug(
  slugParts: readonly string[]
): Promise<{ entry: DocsIndexEntry; markdown: string } | null> {
  return readDocsMarkdownBySlug(
    await getVisibleHelpIndexForUser(),
    getSyncedDocsRoot(),
    slugParts
  );
}

export function getHelpShellDescription(): string {
  return 'Product help for Alice.';
}
