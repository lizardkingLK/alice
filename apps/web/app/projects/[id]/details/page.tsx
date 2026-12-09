import { renderProjectDetailsRouteView } from '@/app/projects/[id]/_components/project-details-route-view';
import type { RawSearchParams } from '@/lib/search-params';

export default async function ProjectDetailsOverviewPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam } = await params;
  const resolvedSearchParams = await searchParams;

  return renderProjectDetailsRouteView({
    rawParam,
    tab: 'details',
    searchParams,
    resolvedSearchParams,
  });
}
