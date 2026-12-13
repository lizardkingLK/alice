import { Suspense, type ReactNode } from 'react';
import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { RegistryPageSkeleton } from '@/components/registry-page-skeleton';
import type { ExplicitRouteProjectScope } from '@/lib/projects/resolve-global-project';

export type RegistrySkeletonProps = {
  readonly columnCount?: number;
  readonly rowCount?: number;
  readonly showTabs?: boolean;
};

export type RegistryPageMeta = {
  readonly description: string;
  readonly skeleton: RegistrySkeletonProps;
};

/** Shared shell copy + skeleton props for registry list routes. */
export const REGISTRY_PAGES = {
  users: {
    description:
      'Manage application users, assign workspace roles, and control access.',
    skeleton: { columnCount: 5, rowCount: 8, showTabs: true },
  },
  projects: {
    description: 'Organize project administration.',
    skeleton: { columnCount: 6, rowCount: 8, showTabs: true },
  },
  calendar: {
    description: 'Track and plan work items on a visual timeline calendar.',
    skeleton: { columnCount: 7, rowCount: 6, showTabs: false },
  },
  sprints: {
    description: 'Plan and track team sprints.',
    skeleton: { columnCount: 5, rowCount: 6, showTabs: true },
  },
  issues: {
    description: 'Browse GitHub issues synced from project-bound repositories.',
    skeleton: { columnCount: 6, rowCount: 8, showTabs: true },
  },
  manager: {
    description: 'Manage teams workload and engineering resources.',
    skeleton: { columnCount: 6, rowCount: 8, showTabs: true },
  },
  workItems: {
    description: 'Manage Work Items.',
    /** Default visible count (7); overridden from cookie at request time. */
    skeleton: { columnCount: 7, rowCount: 8 },
  },
  views: {
    description:
      'Manage saved page snapshots, share them with teammates, and archive ones you no longer need.',
    skeleton: { columnCount: 5, rowCount: 8, showTabs: true },
  },
  charts: {
    description:
      'Manage chart workspaces, share them with teammates, and open a board to arrange widgets.',
    skeleton: { columnCount: 4, rowCount: 8, showTabs: true },
  },
} as const satisfies Record<string, RegistryPageMeta>;

type RegistrySuspensePageProps = {
  readonly meta: RegistryPageMeta;
  readonly explicitProjectScope?: ExplicitRouteProjectScope;
  readonly unauthorizedProjectFallback?: {
    readonly projectName: string;
    readonly projectKey?: string | null;
  };
  readonly children: ReactNode;
};

/** Dashboard shell + Suspense fallback for registry list pages. */
export function RegistrySuspensePage({
  meta,
  explicitProjectScope,
  unauthorizedProjectFallback,
  children,
}: Readonly<RegistrySuspensePageProps>) {
  return (
    <DashboardShell
      description={meta.description}
      explicitProjectScope={explicitProjectScope}
      unauthorizedProjectFallback={unauthorizedProjectFallback}
    >
      <Suspense fallback={<RegistryPageSkeleton {...meta.skeleton} />}>
        {children}
      </Suspense>
    </DashboardShell>
  );
}

type RegistryLoadingPageProps = {
  readonly meta: RegistryPageMeta;
};

/** Instant loading UI that mirrors the Suspense fallback for a registry route. */
export function RegistryLoadingPage({
  meta,
}: Readonly<RegistryLoadingPageProps>) {
  return (
    <DashboardShell description={meta.description}>
      <RegistryPageSkeleton {...meta.skeleton} />
    </DashboardShell>
  );
}
