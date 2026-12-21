import { Metadata } from 'next';
import { IssuesData } from '@/app/issues/_components/issues-data';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import { REGISTRY_PAGES } from '@/components/registry-page-shell';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Issues',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectIssuesPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'issues',
    areaLabel: 'Issues',
    description: REGISTRY_PAGES.issues.description,
    searchParams: await searchParams,
    fallback: <RegistryPageSkeleton {...REGISTRY_PAGES.issues.skeleton} />,
    renderAll: (injected) => <IssuesData searchParams={injected} />,
    renderProject: ({ injectedSearchParams }) => (
      <IssuesData searchParams={injectedSearchParams} />
    ),
  });
}
