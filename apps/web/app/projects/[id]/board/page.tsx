import { Metadata } from 'next';
import { BoardData } from '@/app/board/_components/board-data';
import { BoardPageSkeleton } from '@/app/board/_components/board-page-skeleton';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Board',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectBoardPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'board',
    areaLabel: 'Board',
    description:
      'Track progress, update task statuses, and organize work-items in real-time.',
    contentScrollable: false,
    searchParams: await searchParams,
    resolveSprintQuery: true,
    fallback: <BoardPageSkeleton />,
    renderAll: (injected) => <BoardData searchParams={injected} />,
    renderProject: ({ injectedSearchParams }) => (
      <BoardData searchParams={injectedSearchParams} />
    ),
  });
}
