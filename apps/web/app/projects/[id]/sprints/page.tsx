import { redirect } from 'next/navigation';
import {
  projectDetailHref,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';
import { resolveProjectPathParam } from '@/app/projects/_helpers/resolve-project-path';
import { UnauthorizedProjectRouteShell } from '@/app/projects/_components/unauthorized-project-route-shell';
import type { RawSearchParams } from '@/lib/search-params';

/**
 * List route kept for bookmarks / old links. Sprints stay inside the project
 * shell via `?tab=sprints` (sprint summary / nested detail keep their paths).
 */
export default async function ProjectSprintsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;
  const resolvedSearchParams = await searchParams;
  const resolved = await resolveProjectPathParam({
    rawParam,
    area: 'sprints',
    searchParams: resolvedSearchParams,
  });
  if (!resolved.authorized) {
    return (
      <UnauthorizedProjectRouteShell
        parentLabel="Projects"
        parentHref="/projects"
      />
    );
  }
  const { projectKey } = resolved;

  const rest: RawSearchParams = { ...resolvedSearchParams };
  delete rest.tab;

  redirect(
    withProjectSearchParams(projectDetailHref(projectKey, 'sprints'), rest)
  );
}
