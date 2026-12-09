import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';

type UnauthorizedProjectRouteShellProps = {
  readonly description?: string;
  readonly parentLabel: string;
  readonly parentHref: string;
};

/**
 * Neutral access-denied shell for unauthorized project routes.
 * Renders `<ProjectWorkspaceAccessDenied />` without revealing project names,
 * keys, or nested resource existence.
 */
export function UnauthorizedProjectRouteShell({
  description,
  parentLabel,
  parentHref,
}: Readonly<UnauthorizedProjectRouteShellProps>) {
  return (
    <DashboardShell
      description={description}
      breadcrumbOverrides={[
        { label: 'Dashboard', url: '/dashboard' },
        { label: parentLabel, url: parentHref },
      ]}
      explicitProjectScope={{ kind: 'project', projectKey: '__unauthorized__' }}
      unauthorizedProjectFallback={{
        projectName: 'this project',
        projectKey: null,
      }}
    >
      {null}
    </DashboardShell>
  );
}
