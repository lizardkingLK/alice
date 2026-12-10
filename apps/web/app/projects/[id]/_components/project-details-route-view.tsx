import { Suspense } from 'react';
import { ProjectDetailsData } from '@/app/projects/[id]/_components/project-details-data';
import { ProjectDetailsContentSkeleton } from '@/app/projects/[id]/_components/project-details-skeleton';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import type { ProjectDetailsTab, RawSearchParams } from '@/lib/search-params';

/**
 * Renders only the tab content pane inside `details/layout.tsx` so the
 * outer DashboardShell and ProjectDetailsSidebar stay mounted across tab clicks.
 */
export async function renderProjectDetailsTabPanel({
  rawParam,
  tab = 'details',
  searchParams,
  resolvedSearchParams,
}: Readonly<{
  rawParam: string;
  tab?: ProjectDetailsTab;
  searchParams: Promise<RawSearchParams>;
  resolvedSearchParams: RawSearchParams;
}>) {
  const resolved = await resolveProjectPathParam({
    rawParam,
    area: 'details',
    detailsTab: tab,
    searchParams: resolvedSearchParams,
  });

  if (!resolved.authorized) {
    return null;
  }

  return (
    <Suspense fallback={<ProjectDetailsContentSkeleton />}>
      <ProjectDetailsData
        projectId={resolved.project.id}
        project={resolved.project}
        searchParams={searchParams}
        initialTab={tab}
        hideSidebar
      />
    </Suspense>
  );
}
