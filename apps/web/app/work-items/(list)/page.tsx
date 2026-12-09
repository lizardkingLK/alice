import { WorkItemsData } from '@/app/work-items/_components/work-items-data';
import { redirectLegacyGlobalFilterQuery } from '@/app/board/_helpers/redirect-legacy-filter-query';
import {
  REGISTRY_PAGES,
  RegistrySuspensePage,
} from '@/components/registry-page-shell';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import type { RawSearchParams } from '@/lib/search-params';

/**
 * Keep the shell sync so Suspense can paint immediately; await searchParams
 * only for the legacy UUID query → path redirect.
 */
export default async function WorkItemsDashboard({
  searchParams,
}: Readonly<{
  searchParams: Promise<RawSearchParams>;
}>) {
  const resolvedSearchParams = await searchParams;
  await redirectLegacyGlobalFilterQuery({
    area: 'work-items',
    searchParams: resolvedSearchParams,
  });

  const rawProject = Array.isArray(resolvedSearchParams.project)
    ? resolvedSearchParams.project[0]
    : resolvedSearchParams.project;
  const explicitProjectScope = parseExplicitProjectScope({
    projectId: rawProject,
  });

  return (
    <RegistrySuspensePage
      meta={REGISTRY_PAGES.workItems}
      explicitProjectScope={explicitProjectScope}
    >
      <WorkItemsData searchParams={Promise.resolve(resolvedSearchParams)} />
    </RegistrySuspensePage>
  );
}
