import { notFound, redirect } from 'next/navigation';
import { renderProjectDetailsRouteView } from '@/app/projects/[id]/_components/project-details-route-view';
import {
  projectDetailHref,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';
import {
  parseProjectDetailsTab,
  type ProjectDetailsTab,
  type RawSearchParams,
} from '@/lib/search-params';

const VALID_DETAILS_TAB_SEGMENTS = new Set<string>([
  'details',
  'members',
  'teams',
  'work-items',
  'sprints',
  'integrations',
  'fields',
  'workflow',
  'types',
  'settings',
]);

export default async function ProjectDetailsTabPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string; tab: string }>;
  searchParams: Promise<RawSearchParams>;
}>) {
  const { id: rawParam, tab: rawTab } = await params;
  const resolvedSearchParams = await searchParams;
  const normalizedTab = rawTab.trim().toLowerCase();

  if (!VALID_DETAILS_TAB_SEGMENTS.has(normalizedTab)) {
    notFound();
  }

  const parsedTab: ProjectDetailsTab = parseProjectDetailsTab(normalizedTab);

  // Canonicalize legacy `settings` → `types` or uppercase segment casing.
  if (rawTab !== parsedTab) {
    redirect(
      withProjectSearchParams(
        projectDetailHref(rawParam, parsedTab),
        resolvedSearchParams
      )
    );
  }

  return renderProjectDetailsRouteView({
    rawParam,
    tab: parsedTab,
    searchParams,
    resolvedSearchParams,
  });
}
