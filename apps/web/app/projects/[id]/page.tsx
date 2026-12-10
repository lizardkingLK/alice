import { redirect } from 'next/navigation';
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

  // Enforce authorization before canonical UUID/key or details redirects.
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

  const rawTab = Array.isArray(resolvedSearchParams.tab)
    ? resolvedSearchParams.tab[0]
    : resolvedSearchParams.tab;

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

  if (rawTab) {
    const parsedTab = parseProjectDetailsTab(rawTab);
    const target =
      parsedTab === 'details'
        ? `/projects/${resolved.projectKey}/details`
        : projectDetailHref(resolved.projectKey, parsedTab);
    redirect(withProjectSearchParams(target, rest));
  }

  // Enter the persistent `details/layout.tsx` shell so tab clicks never reload the sidebar.
  redirect(
    withProjectSearchParams(`/projects/${resolved.projectKey}/details`, rest)
  );
}
