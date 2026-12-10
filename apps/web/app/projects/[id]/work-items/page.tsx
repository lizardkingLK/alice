import { Metadata } from 'next';
import { WorkItemsData } from '@/app/work-items/_components/work-items-data';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import { REGISTRY_PAGES } from '@/components/registry-page-shell';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Work Items',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectWorkItemsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'work-items',
    areaLabel: 'Work Items',
    description: REGISTRY_PAGES.workItems.description,
    searchParams: await searchParams,
    resolveSprintQuery: true,
    fallback: <RegistryPageSkeleton {...REGISTRY_PAGES.workItems.skeleton} />,
    renderAll: (injected) => <WorkItemsData searchParams={injected} />,
    renderProject: ({ injectedSearchParams }) => (
      <WorkItemsData searchParams={injectedSearchParams} />
    ),
  });
}
