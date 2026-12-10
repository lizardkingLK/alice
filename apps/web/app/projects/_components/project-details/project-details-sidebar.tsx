'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ClipboardPenLine,
  GitBranch,
  Info,
  Network,
  PanelLeft,
  PanelLeftClose,
  Plug,
  Shapes,
  SlidersHorizontal,
  Timer,
  Users,
} from '@repo/ui/lib/icons';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@repo/ui/components/ui/avatar';
import { Button } from '@repo/ui/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { cn } from '@repo/ui/lib/utils';
import { persistProjectDetailsSidebarOpen } from '@/app/projects/_helpers/project-details-sidebar-storage';
import {
  normalizeProjectKey,
  projectDetailHref,
} from '@/app/projects/_helpers/project-links';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';
import {
  parseProjectDetailsTab,
  type ProjectDetailsTab as ProjectDetailsTabId,
} from '@/lib/search-params';

export const MANAGER_ONLY_TABS = new Set<ProjectDetailsTabId>([
  'teams',
  'sprints',
  'integrations',
  'fields',
  'workflow',
  'types',
]);

type ProjectNavItem = {
  readonly id: ProjectDetailsTabId;
  readonly label: string;
  readonly Icon: typeof Info;
  readonly managerOrAdminOnly?: boolean;
};

const PROJECT_NAV_ITEMS: ReadonlyArray<ProjectNavItem> = [
  { id: 'details', label: 'Details', Icon: Info },
  { id: 'members', label: 'Members', Icon: Users },
  { id: 'teams', label: 'Teams', Icon: Network, managerOrAdminOnly: true },
  { id: 'work-items', label: 'Work Items', Icon: ClipboardPenLine },
  { id: 'sprints', label: 'Sprints', Icon: Timer, managerOrAdminOnly: true },
  {
    id: 'integrations',
    label: 'Integrations',
    Icon: Plug,
    managerOrAdminOnly: true,
  },
  {
    id: 'fields',
    label: 'Fields',
    Icon: SlidersHorizontal,
    managerOrAdminOnly: true,
  },
  {
    id: 'workflow',
    label: 'Workflow',
    Icon: GitBranch,
    managerOrAdminOnly: true,
  },
  { id: 'types', label: 'Types', Icon: Shapes, managerOrAdminOnly: true },
];

export function resolveVisibleProjectTab(
  requestedTab: ProjectDetailsTabId,
  canEditProject: boolean
): ProjectDetailsTabId {
  if (!canEditProject && MANAGER_ONLY_TABS.has(requestedTab)) {
    return 'details';
  }
  return requestedTab;
}

function resolveTabFromPathname(pathname: string): ProjectDetailsTabId {
  const segments = pathname.split('/').filter(Boolean);
  // `/projects/<key>/details/<tab>`
  if (segments[0] === 'projects' && segments[2] === 'details') {
    return parseProjectDetailsTab(segments[3]);
  }
  return 'details';
}

function ProjectSidebarBrand({
  project,
  collapsed,
}: Readonly<{ project: Project; collapsed: boolean }>) {
  const keyLetters = (project.key || project.name).slice(0, 2).toUpperCase();

  if (collapsed) {
    return (
      <div className="flex justify-center px-1.5 py-3">
        <Avatar
          size="sm"
          className="border-border/60 rounded-lg border after:rounded-lg"
          title={project.name}
        >
          {project.logo_url ? (
            <AvatarImage src={project.logo_url} alt={`${project.name} logo`} />
          ) : null}
          <AvatarFallback className="bg-primary/10 text-primary rounded-lg text-[10px] font-bold">
            {keyLetters}
          </AvatarFallback>
        </Avatar>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 px-4 py-4 sm:px-5">
      <Avatar
        size="default"
        className="border-border/60 shrink-0 rounded-lg border after:rounded-lg"
      >
        {project.logo_url ? (
          <AvatarImage src={project.logo_url} alt={`${project.name} logo`} />
        ) : null}
        <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
          {keyLetters}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
          Project
        </span>
        <TruncatedText className="text-foreground mt-0.5 text-sm font-semibold">
          {project.name}
        </TruncatedText>
      </div>
    </div>
  );
}

function ProjectSidebarCollapseToggle({
  expanded,
  onToggle,
}: Readonly<{ expanded: boolean; onToggle: () => void }>) {
  return (
    <div
      className={cn(
        'border-border hidden shrink-0 border-t p-2 md:flex',
        expanded ? 'justify-start' : 'justify-center'
      )}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="text-muted-foreground hover:text-foreground border-border/60 size-8 bg-transparent shadow-none"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls="project-details-sidebar-nav"
        aria-label={
          expanded ? 'Collapse project sidebar' : 'Expand project sidebar'
        }
      >
        {expanded ? (
          <PanelLeftClose className="size-4" />
        ) : (
          <PanelLeft className="size-4" />
        )}
      </Button>
    </div>
  );
}

export function ProjectDetailsSidebar({
  project,
  canEditProject,
  currentUserId,
  initialSidebarOpen = true,
  activeTab: explicitActiveTab,
  useDetailsLayout = false,
}: Readonly<{
  project: Project;
  canEditProject: boolean;
  currentUserId?: string | null;
  initialSidebarOpen?: boolean;
  activeTab?: ProjectDetailsTabId;
  /** Keep the Details tab inside `/projects/{KEY}/details` so the layout never unmounts. */
  useDetailsLayout?: boolean;
}>) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(initialSidebarOpen);

  const requestedTab = explicitActiveTab ?? resolveTabFromPathname(pathname);
  const activeTab = resolveVisibleProjectTab(requestedTab, canEditProject);

  const visibleNavItems = PROJECT_NAV_ITEMS.filter(
    (item) => !item.managerOrAdminOnly || canEditProject
  );

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      persistProjectDetailsSidebarOpen(currentUserId, next);
      return next;
    });
  };

  return (
    <TooltipProvider delayDuration={300}>
      <aside
        className={cn(
          'border-border shrink-0 border-b md:flex md:h-full md:flex-col md:border-r md:border-b-0',
          sidebarOpen ? 'md:w-56' : 'md:w-14'
        )}
      >
        <ProjectSidebarBrand project={project} collapsed={!sidebarOpen} />
        <nav
          id="project-details-sidebar-nav"
          aria-label="Project sections"
          className={cn(
            'min-h-0 flex-1 overflow-x-auto px-2 pb-2 md:overflow-x-visible md:overflow-y-auto md:pb-3',
            !sidebarOpen && 'md:px-1.5'
          )}
        >
          <ul className="flex flex-row gap-0.5 md:flex-col">
            {visibleNavItems.map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              const href =
                useDetailsLayout && id === 'details'
                  ? `/projects/${normalizeProjectKey(project.key)}/details`
                  : projectDetailHref(project.key, id);
              const linkClassName = cn(
                'flex items-center rounded-lg text-left text-sm whitespace-nowrap transition-colors',
                sidebarOpen
                  ? 'w-full gap-2.5 px-3 py-2'
                  : 'md:size-10 md:justify-center md:px-0 md:py-0',
                !sidebarOpen && 'gap-2.5 px-3 py-2',
                isActive
                  ? 'bg-muted text-foreground font-medium'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              );

              const link = (
                <Link
                  href={href}
                  prefetch
                  className={linkClassName}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={label}
                >
                  <Icon className="size-4 shrink-0" />
                  <span
                    className={cn(
                      'min-w-0 leading-snug',
                      !sidebarOpen && 'md:hidden'
                    )}
                  >
                    {label}
                  </span>
                </Link>
              );

              return (
                <li key={id} className="shrink-0">
                  {!sidebarOpen ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right" className="hidden md:block">
                        {label}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
        <ProjectSidebarCollapseToggle
          expanded={sidebarOpen}
          onToggle={toggleSidebar}
        />
      </aside>
    </TooltipProvider>
  );
}
