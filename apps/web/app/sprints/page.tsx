import { Metadata } from 'next';
import { SprintsData } from '@/app/sprints/_components/sprints-data';
import {
  REGISTRY_PAGES,
  RegistrySuspensePage,
} from '@/components/registry-page-shell';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Sprints',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function SprintsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<RawSearchParams>;
}>) {
  const resolvedSearchParams = await searchParams;
  const rawProject = Array.isArray(resolvedSearchParams.project)
    ? resolvedSearchParams.project[0]
    : resolvedSearchParams.project;
  const explicitProjectScope = parseExplicitProjectScope({
    projectId: rawProject,
  });

  return (
    <RegistrySuspensePage
      meta={REGISTRY_PAGES.sprints}
      explicitProjectScope={explicitProjectScope}
      unauthorizedProjectFallback={
        explicitProjectScope.kind === 'project'
          ? { projectName: 'Selected project' }
          : undefined
      }
    >
      <SprintsData searchParams={Promise.resolve(resolvedSearchParams)} />
    </RegistrySuspensePage>
  );
}
