import { Metadata } from 'next';
import { IssuesData } from '@/app/issues/_components/issues-data';
import {
  REGISTRY_PAGES,
  RegistrySuspensePage,
} from '@/components/registry-page-shell';
import { parseExplicitProjectScope } from '@/lib/projects/resolve-global-project';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Issues',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function IssuesPage({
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
      meta={REGISTRY_PAGES.issues}
      explicitProjectScope={explicitProjectScope}
      unauthorizedProjectFallback={
        explicitProjectScope.kind === 'project'
          ? { projectName: 'Selected project' }
          : undefined
      }
    >
      <IssuesData searchParams={Promise.resolve(resolvedSearchParams)} />
    </RegistrySuspensePage>
  );
}
