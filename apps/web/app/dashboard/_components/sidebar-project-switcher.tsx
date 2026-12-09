'use client';

import { useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Check,
  ChevronsUpDown,
  FolderKanban,
  Layers,
  Menu,
  Search,
} from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import { Input } from '@repo/ui/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@repo/ui/components/ui/popover';
import { ScrollArea } from '@repo/ui/components/ui/scroll-area';
import { useSidebar } from '@repo/ui/components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import { clearBoardDefaults } from '@/app/board/_helpers/board-defaults-storage';
import {
  useOptionalGlobalProject,
  type GlobalProjectContextValue,
} from '@/components/projects/global-project-provider';
import type { GlobalProjectOption } from '@/lib/projects/global-project-cookie';
import {
  resolveProjectSwitchNavigation,
  type ProjectSwitchTarget,
} from '@/lib/projects/global-project-navigation';
import { ProjectMark } from '@/components/project-mark';

const ALL_PROJECTS_LABEL = 'All Projects';

function resolveTriggerPresentation(
  activeProject: GlobalProjectOption | null,
  projectsCount: number,
  isUnauthorized: boolean,
  isArchived: boolean
) {
  if (isUnauthorized) {
    return {
      label: 'No access',
      subLabel: 'Select an authorized project',
      tooltip: 'Project: No access',
    };
  }

  if (activeProject && isArchived) {
    return {
      label: activeProject.name,
      subLabel: `${activeProject.key} · Archived`,
      tooltip: `${activeProject.key} · ${activeProject.name} (Archived)`,
    };
  }

  if (activeProject) {
    return {
      label: activeProject.name,
      subLabel: activeProject.key,
      tooltip: `${activeProject.key} · ${activeProject.name}`,
    };
  }

  return {
    label: ALL_PROJECTS_LABEL,
    subLabel: `${projectsCount} active`,
    tooltip: ALL_PROJECTS_LABEL,
  };
}

function persistProjectPreference(
  ctx: GlobalProjectContextValue,
  nextProjectId: string | null
): void {
  if (nextProjectId === null) {
    ctx.clearSavedProject();
    if (ctx.userId) {
      clearBoardDefaults(ctx.userId);
    }
    return;
  }

  ctx.setSavedProject(nextProjectId);
}

function ProjectCollapsedMark({
  activeProject,
  isUnauthorized,
}: Readonly<{
  activeProject: GlobalProjectOption | null;
  isUnauthorized: boolean;
}>) {
  if (!activeProject || isUnauthorized) {
    return <Menu className="size-4 shrink-0" aria-hidden />;
  }

  return (
    <ProjectMark
      project={activeProject}
      shape="circle"
      sizeClassName="size-7"
    />
  );
}

function ProjectOptionRow({
  project,
  isSelected,
  onSelect,
}: Readonly<{
  project: GlobalProjectOption;
  isSelected: boolean;
  // eslint-disable-next-line no-unused-vars -- click callback
  onSelect: (target: ProjectSwitchTarget) => void;
}>) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect({ id: project.id, key: project.key })}
      className={cn(
        'hover:bg-accent hover:text-accent-foreground flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm',
        isSelected && 'bg-accent/60 font-medium'
      )}
    >
      <FolderKanban className="text-muted-foreground size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{project.name}</span>
      <span className="text-muted-foreground shrink-0 font-mono text-[11px]">
        {project.key}
      </span>
      {isSelected ? <Check className="size-4 shrink-0" aria-hidden /> : null}
    </button>
  );
}

export function SidebarProjectSwitcher() {
  const globalProject = useOptionalGlobalProject();
  const { state, isMobile } = useSidebar();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isCollapsed = state === 'collapsed' && !isMobile;
  const trimmedQuery = query.trim().toLowerCase();

  const filteredProjects = useMemo(() => {
    const projects = globalProject?.projects ?? [];
    if (!trimmedQuery) {
      return projects;
    }
    return projects.filter(
      (project) =>
        project.name.toLowerCase().includes(trimmedQuery) ||
        project.key.toLowerCase().includes(trimmedQuery)
    );
  }, [globalProject?.projects, trimmedQuery]);

  if (!globalProject) {
    return null;
  }

  const {
    projects,
    activeProject,
    activeProjectId,
    isActiveProjectArchived,
    savedProjectId,
    isRouteOverride,
    isExplicitRouteUnauthorized,
    isAllProjects,
  } = globalProject;

  const showAllOption =
    !trimmedQuery || ALL_PROJECTS_LABEL.toLowerCase().includes(trimmedQuery);
  const hasAnyMatches = showAllOption || filteredProjects.length > 0;
  const trigger = resolveTriggerPresentation(
    activeProject,
    projects.length,
    isExplicitRouteUnauthorized,
    isActiveProjectArchived
  );

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setQuery('');
    }
  };

  const handleSelect = (target: ProjectSwitchTarget) => {
    setOpen(false);
    setQuery('');

    const nextProjectId = target?.id ?? null;
    const isSameEffective =
      !isExplicitRouteUnauthorized && nextProjectId === activeProjectId;

    if (isSameEffective) {
      if (isRouteOverride && savedProjectId !== nextProjectId) {
        persistProjectPreference(globalProject, nextProjectId);
      }
      return;
    }

    persistProjectPreference(globalProject, nextProjectId);

    const transition = resolveProjectSwitchNavigation({
      pathname,
      searchParams,
      target,
    });

    if (transition.action === 'navigate') {
      router.push(transition.href);
    } else if (transition.action === 'refresh') {
      router.refresh();
    }
  };

  /*
   * Keep one DOM tree for expanded/collapsed. Visibility is toggled with
   * `group-data-[collapsible=icon]` so SSR and client markup match even when
   * cookie/open state is mid-sync. Avoid Radix Avatar (image-load state
   * hydrates differently) and avoid Tooltip-only-when-collapsed branching.
   */
  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Project switcher: ${trigger.label}`}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(
                'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex w-full cursor-pointer items-center rounded-md text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
                'gap-2 px-2 py-1.5',
                'group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0'
              )}
            >
              <span className="hidden shrink-0 items-center justify-center group-data-[collapsible=icon]:flex">
                <ProjectCollapsedMark
                  activeProject={activeProject}
                  isUnauthorized={isExplicitRouteUnauthorized}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm leading-tight font-semibold">
                  {trigger.label}
                </span>
                <span className="text-muted-foreground truncate text-[11px] leading-tight">
                  {trigger.subLabel}
                </span>
              </span>
              <ChevronsUpDown
                className="text-muted-foreground size-4 shrink-0 group-data-[collapsible=icon]:hidden"
                aria-hidden
              />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent
          side="right"
          align="center"
          hidden={state !== 'collapsed' || isMobile}
        >
          {trigger.tooltip}
        </TooltipContent>
      </Tooltip>

      <PopoverContent
        align="start"
        side={isCollapsed ? 'right' : 'bottom'}
        className="w-64 p-0"
      >
        <div className="border-b p-2">
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search projects..."
              aria-label="Search projects"
              className="h-8 pl-8 text-sm"
            />
          </div>
        </div>

        <ScrollArea className="max-h-72">
          <fieldset className="m-0 flex min-w-0 flex-col gap-0.5 border-0 p-1">
            <legend className="sr-only">Projects</legend>
            {showAllOption ? (
              <button
                type="button"
                aria-pressed={isAllProjects}
                onClick={() => handleSelect(null)}
                className={cn(
                  'hover:bg-accent hover:text-accent-foreground flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm',
                  isAllProjects && 'bg-accent/60 font-medium'
                )}
              >
                <Layers className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  {ALL_PROJECTS_LABEL}
                </span>
                {isAllProjects ? (
                  <Check className="size-4 shrink-0" aria-hidden />
                ) : null}
              </button>
            ) : null}

            {filteredProjects.map((project) => (
              <ProjectOptionRow
                key={project.id}
                project={project}
                isSelected={
                  !isExplicitRouteUnauthorized && activeProjectId === project.id
                }
                onSelect={handleSelect}
              />
            ))}

            {projects.length === 0 && !trimmedQuery ? (
              <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                No active projects available.
              </p>
            ) : null}

            {!hasAnyMatches ? (
              <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                No matching projects.
              </p>
            ) : null}
          </fieldset>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
