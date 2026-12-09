import { redirect } from 'next/navigation';
import { renderProjectDetailsRouteView } from '@/app/projects/[id]/_components/project-details-route-view';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import {
  projectDetailHref,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';
import { projectScopedHref } from '@/app/projects/_helpers/project-tree-links';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import {
  parseProjectDetailsTab,
  type RawSearchParams,
} from '@/lib/search-params';

export default async function ProjectDetailsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;
  const resolvedSearchParams = await searchParams;
  const rawTab = Array.isArray(resolvedSearchParams.tab)
    ? resolvedSearchParams.tab[0]
    : resolvedSearchParams.tab;

  // Redirect legacy `?tab=...` bookmarks to canonical path-parameterized routes.
  if (rawTab) {
    const resolved = await resolveProjectPathParam({
      rawParam,
      area: 'details',
      searchParams: resolvedSearchParams,
    });
    if (!resolved.authorized) {
      return (
        <UnauthorizedProjectRouteShell
          description="Workspace configurations for this project"
          parentLabel="Projects"
          parentHref="/projects"
        />
      );
    }

    const rest: RawSearchParams = { ...resolvedSearchParams };
    delete rest.tab;

    if (rawTab === 'backlog' || rawTab === 'member' || rawTab === 'board') {
      redirect(
        withProjectSearchParams(
          projectScopedHref({
            projectKeyOrId: resolved.projectKey,
            area: rawTab,
          }),
          rest
        )
      );
    }

    const parsedTab = parseProjectDetailsTab(rawTab);
    redirect(
      withProjectSearchParams(
        projectDetailHref(resolved.projectKey, parsedTab),
        rest
      )
    );
  }

  return renderProjectDetailsRouteView({
    rawParam,
    tab: 'details',
    searchParams,
    resolvedSearchParams,
  });
}
