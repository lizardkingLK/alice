import type { ReactNode } from 'react';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { DocsShell } from '@/app/docs/_components/docs-shell';
import type { DashboardBreadcrumbOverride } from '@/app/dashboard/_components/dashboard-breadcrumb';
import type {
  DocsBasePath,
  DocsIndexEntry,
  DocsSectionGroup,
} from '@/lib/docs/docs-shared';

export { DOCS_CONTENT_ROBOTS } from '@/lib/docs/docs-robots';

type DocsContentPageFrameProps = {
  readonly children: ReactNode;
  readonly breadcrumbOverrides?: DashboardBreadcrumbOverride[];
  readonly breadcrumbAsTrail?: boolean;
  readonly description: string;
  readonly sections: ReadonlyArray<DocsSectionGroup>;
  readonly entries: readonly DocsIndexEntry[];
  readonly basePath: DocsBasePath;
  readonly searchLabel: string;
  readonly dialogTitle: string;
  readonly dialogDescription: string;
  readonly emptyLabel: string;
};

/** Shared DashboardShell + DocsShell chrome for Help and Docs routes. */
export function DocsContentPageFrame({
  children,
  breadcrumbOverrides,
  breadcrumbAsTrail,
  description,
  sections,
  entries,
  basePath,
  searchLabel,
  dialogTitle,
  dialogDescription,
  emptyLabel,
}: DocsContentPageFrameProps) {
  return (
    <DashboardShell
      description={description}
      contentClassName="p-4 sm:p-6"
      breadcrumbOverrides={breadcrumbOverrides}
      breadcrumbAsTrail={breadcrumbAsTrail}
      stickyHeader
    >
      <DocsShell
        sections={sections}
        entries={entries}
        basePath={basePath}
        searchLabel={searchLabel}
        dialogTitle={dialogTitle}
        dialogDescription={dialogDescription}
        emptyLabel={emptyLabel}
      >
        {children}
      </DocsShell>
    </DashboardShell>
  );
}
