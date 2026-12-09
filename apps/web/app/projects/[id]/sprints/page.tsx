import { Metadata } from 'next';
import { SprintsData } from '@/app/sprints/_components/sprints-data';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import { REGISTRY_PAGES } from '@/components/registry-page-shell';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Sprints',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectSprintsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'sprints',
    areaLabel: 'Sprints',
    description: REGISTRY_PAGES.sprints.description,
    searchParams: await searchParams,
    fallback: <RegistryPageSkeleton {...REGISTRY_PAGES.sprints.skeleton} />,
    renderAll: (injected) => <SprintsData searchParams={injected} />,
    renderProject: ({ injectedSearchParams }) => (
      <SprintsData searchParams={injectedSearchParams} />
    ),
  });
}
