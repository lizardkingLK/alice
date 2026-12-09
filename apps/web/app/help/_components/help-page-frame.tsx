import type { ReactNode } from 'react';
import { DocsContentPageFrame } from '@/app/docs/_components/docs-content-page-frame';
import {
  getHelpIndex,
  getHelpSections,
  getHelpShellDescription,
} from '@/app/help/_lib/help';
import type { DashboardBreadcrumbOverride } from '@/app/dashboard/_components/dashboard-breadcrumb';

export { DOCS_CONTENT_ROBOTS as HELP_ROBOTS } from '@/app/docs/_components/docs-content-page-frame';

type HelpPageFrameProps = {
  readonly children: ReactNode;
  readonly breadcrumbOverrides?: DashboardBreadcrumbOverride[];
  readonly breadcrumbAsTrail?: boolean;
};

/** Help chrome — role-filtered product help. */
export async function HelpPageFrame({
  children,
  breadcrumbOverrides,
  breadcrumbAsTrail,
}: HelpPageFrameProps) {
  const [sections, entries] = await Promise.all([
    getHelpSections(),
    getHelpIndex(),
  ]);

  return (
    <DocsContentPageFrame
      description={getHelpShellDescription()}
      sections={sections}
      entries={entries}
      basePath="/help"
      searchLabel="Search help…"
      dialogTitle="Search help"
      dialogDescription="Find a help topic by title or content."
      emptyLabel="No matching help pages."
      breadcrumbOverrides={breadcrumbOverrides}
      breadcrumbAsTrail={breadcrumbAsTrail}
    >
      {children}
    </DocsContentPageFrame>
  );
}
