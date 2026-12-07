import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { SidebarInset, SidebarProvider } from '@repo/ui/components/ui/sidebar';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import { cn } from '@repo/ui/lib/utils';
import { getDbUser } from '@/lib/auth';
import { GlobalProjectProvider } from '@/components/projects/global-project-provider';
import { ProjectWorkspaceAccessDenied } from '@/app/projects/_components/project-details/project-workspace-access-denied';
import { resolveServerGlobalProject } from '@/lib/projects/global-project.server';
import {
  parseExplicitProjectScope,
  type ExplicitRouteProjectScope,
} from '@/lib/projects/resolve-global-project';
import { DashboardHeader } from './dashboard-header';
import { DashboardSidebar } from './dashboard-sidebar';
import type { DashboardBreadcrumbOverride } from './dashboard-breadcrumb';
import { ChatLauncherProvider } from '@/app/chat/_components/chat-launcher';
import { DashboardRuntimeProviders } from './dashboard-runtime-providers';

const SIDEBAR_COOKIE_NAME = 'sidebar_state';

type DashboardShellProps = {
  description?: string;
  breadcrumbOverrides?: DashboardBreadcrumbOverride[];
  /** When true, `breadcrumbOverrides` is rendered as the full crumb trail. */
  breadcrumbAsTrail?: boolean;
  /** Sidebar favorite label override (e.g. work-item title). */
  favoriteLabel?: string;
  /** Optional project scope for Save View share modes and route-level project precedence. */
  projectId?: string | null;
  /** Optional explicit route project scope (e.g., `{ kind: 'all' }` or `{ kind: 'project', projectKey }`). */
  explicitProjectScope?: ExplicitRouteProjectScope;
  /**
   * When provided and the explicit project route is unauthorized, render the
   * existing `<ProjectWorkspaceAccessDenied />` UI instead of `children`.
   */
  unauthorizedProjectFallback?: {
    readonly projectName: string;
    readonly projectKey?: string | null;
  };
  children: ReactNode;
  /**
   * When true, the top navbar stays pinned while page content scrolls.
   * Default false: header scrolls away with the page.
   */
  stickyHeader?: boolean;
  /**
   * When false, the shell content region does not scroll — the child owns
   * overflow (e.g. chat `ScrollArea`). Default true.
   */
  contentScrollable?: boolean;
  contentClassName?: string;
};

async function readSidebarDefaultOpen(): Promise<boolean> {
  const store = await cookies();
  const value = store.get(SIDEBAR_COOKIE_NAME)?.value;
  if (value === undefined) {
    return true;
  }
  return value === 'true';
}

export async function DashboardShell({
  description,
  breadcrumbOverrides,
  breadcrumbAsTrail,
  favoriteLabel,
  projectId,
  explicitProjectScope,
  unauthorizedProjectFallback,
  children,
  stickyHeader = false,
  contentScrollable = true,
  contentClassName,
}: Readonly<DashboardShellProps>) {
  const [dbUser, sidebarDefaultOpen] = await Promise.all([
    getDbUser(),
    readSidebarDefaultOpen(),
  ]);

  const routeScope =
    explicitProjectScope ?? parseExplicitProjectScope({ projectId });

  const globalProjectState = await resolveServerGlobalProject({
    userId: dbUser?.id ?? null,
    routeScope,
  });

  const header = (
    <DashboardHeader
      description={description}
      breadcrumbOverrides={breadcrumbOverrides}
      breadcrumbAsTrail={breadcrumbAsTrail}
      favoriteLabel={favoriteLabel}
      projectId={projectId}
    />
  );

  const renderedChildren =
    unauthorizedProjectFallback &&
    globalProjectState.isExplicitRouteUnauthorized ? (
      <div className="flex flex-1 items-center justify-center p-6">
        <ProjectWorkspaceAccessDenied
          projectName={unauthorizedProjectFallback.projectName}
          projectKey={unauthorizedProjectFallback.projectKey}
        />
      </div>
    ) : (
      children
    );

  const body = (
    <div className={cn('flex min-h-0 flex-1 flex-col p-6', contentClassName)}>
      {renderedChildren}
    </div>
  );

  const scrollRegionClass = cn(
    'flex min-h-0 flex-1 flex-col',
    contentScrollable ? 'overflow-y-auto' : 'overflow-hidden'
  );

  return (
    <TooltipProvider>
      <GlobalProjectProvider
        userId={dbUser?.id ?? null}
        initialState={globalProjectState}
      >
        <SidebarProvider
          defaultOpen={sidebarDefaultOpen}
          className="h-svh overflow-hidden"
        >
          <DashboardSidebar
            userId={dbUser?.id ?? null}
            role={dbUser?.role ?? null}
          />
          <SidebarInset className="min-h-0 overflow-hidden">
            <ChatLauncherProvider
              currentUserName={dbUser?.name}
              currentUserImageUrl={dbUser?.profile_picture}
              currentUserId={dbUser?.id}
              currentUserRole={dbUser?.role}
            >
              <DashboardRuntimeProviders
                userId={dbUser?.id ?? null}
                initialRole={dbUser?.role ?? null}
              >
                {stickyHeader ? (
                  <>
                    {header}
                    <div className={scrollRegionClass}>{body}</div>
                  </>
                ) : (
                  <div className={scrollRegionClass}>
                    {header}
                    {body}
                  </div>
                )}
              </DashboardRuntimeProviders>
            </ChatLauncherProvider>
          </SidebarInset>
        </SidebarProvider>
      </GlobalProjectProvider>
    </TooltipProvider>
  );
}
