import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { WorkItemsData } from '@/app/work-items/_components/work-items-data';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import { renderProjectWorkspaceRoute } from '@/app/projects/[id]/_components/project-workspace-route-view';
import { getDbUser } from '@/lib/auth';
import { buildLoginPath } from '@/lib/auth-redirect';
import { getRequestPathForLoginNext } from '@/lib/auth-redirect.server';
import type { RawSearchParams } from '@/lib/search-params';
import { MEMBER_PAGE_SKELETON } from '@/app/member/_components/member-page-meta';

export const metadata: Metadata = {
  title: 'My Work',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProjectMemberPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const dbUser = await getDbUser();
  if (!dbUser) {
    redirect(buildLoginPath(await getRequestPathForLoginNext()));
  }

  const { id: rawParam } = await params;

  return renderProjectWorkspaceRoute({
    rawParam,
    area: 'member',
    areaLabel: 'My Work',
    description: 'Your assigned work in this project.',
    allDescription: 'Your assigned work across projects.',
    searchParams: await searchParams,
    fallback: <RegistryPageSkeleton {...MEMBER_PAGE_SKELETON} />,
    renderAll: (injected) => (
      <WorkItemsData
        searchParams={injected}
        lockedAssigneeId={dbUser.id}
        currentUserId={dbUser.id}
      />
    ),
    renderProject: ({ project }) => (
      <WorkItemsData
        searchParams={searchParams}
        lockedAssigneeId={dbUser.id}
        lockedProjectId={project.id}
        currentUserId={dbUser.id}
      />
    ),
  });
}
