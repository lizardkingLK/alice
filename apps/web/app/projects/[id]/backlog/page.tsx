import { Metadata } from 'next';
import { BacklogData } from '@/app/backlog/_components/backlog-data';
import { BacklogPageSkeleton } from '@/app/backlog/_components/backlog-page-skeleton';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Backlog',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectBacklogPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'backlog',
    areaLabel: 'Backlog',
    description:
      'Plan sprints, prioritize tasks, and manage your product backlog.',
    searchParams: await searchParams,
    fallback: <BacklogPageSkeleton />,
    renderAll: () => <BacklogData />,
    renderProject: ({ project }) => (
      <BacklogData lockedProjectId={project.id} />
    ),
  });
}
