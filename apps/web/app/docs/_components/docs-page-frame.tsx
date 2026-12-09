import type { ReactNode } from 'react';
import { DocsContentPageFrame } from '@/app/docs/_components/docs-content-page-frame';
import {
  getDocsIndex,
  getDocsSections,
  getDocsShellDescription,
} from '@/app/docs/_lib/docs';
import type { DashboardBreadcrumbOverride } from '@/app/dashboard/_components/dashboard-breadcrumb';

export { DOCS_CONTENT_ROBOTS as DOCS_ROBOTS } from '@/app/docs/_components/docs-content-page-frame';

type DocsPageFrameProps = {
  readonly children: ReactNode;
  readonly breadcrumbOverrides?: DashboardBreadcrumbOverride[];
  readonly breadcrumbAsTrail?: boolean;
};

/** Docs chrome — engineering surface (dev only at the route layer). */
export async function DocsPageFrame({
  children,
  breadcrumbOverrides,
  breadcrumbAsTrail,
}: DocsPageFrameProps) {
  const [sections, entries] = await Promise.all([
    getDocsSections(),
    getDocsIndex(),
  ]);

  return (
    <DocsContentPageFrame
      description={getDocsShellDescription()}
      sections={sections}
      entries={entries}
      basePath="/docs"
      searchLabel="Search docs…"
      dialogTitle="Search documentation"
      dialogDescription="Find an engineering doc by title or content."
      emptyLabel="No matching docs."
      breadcrumbOverrides={breadcrumbOverrides}
      breadcrumbAsTrail={breadcrumbAsTrail}
    >
      {children}
    </DocsContentPageFrame>
  );
}
