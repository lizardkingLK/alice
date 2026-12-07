import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { WorkItemsData } from '@/app/work-items/_components/work-items-data';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import { redirectLegacyGlobalFilterQuery } from '@/app/board/_helpers/redirect-legacy-filter-query';
import { getDbUser } from '@/lib/auth';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import { buildLoginPath } from '@/lib/auth-redirect';
import { getRequestPathForLoginNext } from '@/lib/auth-redirect.server';
import type { RawSearchParams } from '@/lib/search-params';
import {
  MEMBER_BREADCRUMBS,
  MEMBER_PAGE_DESCRIPTION,
  MEMBER_PAGE_SKELETON,
} from '@/app/member/_components/member-page-meta';

/**
 * Keep this page’s shell sync so Suspense can paint immediately. Cookie-accurate
 * column counts are applied in `loading.tsx` for full route loads.
 */
export default async function MemberDashboard({
  searchParams,
}: Readonly<{
  searchParams: Promise<RawSearchParams>;
}>) {
  const dbUser = await getDbUser();
  if (!dbUser) {
    redirect(buildLoginPath(await getRequestPathForLoginNext()));
  }

  const resolvedSearchParams = await searchParams;
  await redirectLegacyGlobalFilterQuery({
    area: 'member',
    searchParams: resolvedSearchParams,
  });

  const rawProject = Array.isArray(resolvedSearchParams.project)
    ? resolvedSearchParams.project[0]
    : resolvedSearchParams.project;
  const explicitProjectScope = parseExplicitProjectScope({
    projectId: rawProject,
  });

  return (
    <DashboardShell
      description={MEMBER_PAGE_DESCRIPTION}
      breadcrumbOverrides={MEMBER_BREADCRUMBS}
      explicitProjectScope={explicitProjectScope}
    >
      <Suspense fallback={<RegistryPageSkeleton {...MEMBER_PAGE_SKELETON} />}>
        <WorkItemsData
          searchParams={Promise.resolve(resolvedSearchParams)}
          lockedAssigneeId={dbUser.id}
          currentUserId={dbUser.id}
        />
      </Suspense>
    </DashboardShell>
  );
}
