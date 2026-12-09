'use client';

import { useMemo, type DragEvent } from 'react';
import { BacklogDropZone } from '@/app/backlog/_components/backlog-drop-zone';
import { BacklogItemCount } from '@/app/backlog/_components/backlog-item-count';
import { BacklogSprintCapacitySummary } from '@/app/backlog/_components/backlog-sprint-capacity-summary';
import { BacklogSprintDetailsPopover } from '@/app/backlog/_components/backlog-sprint-details-popover';
import type { BacklogCapacityDisplayId } from '@/app/backlog/_helpers/backlog-capacity-display-storage';
import {
  computeSprintCapacity,
  type ProjectTeamMemberCapacity,
} from '@/app/backlog/_helpers/backlog-sprint-capacity';
import type { BacklogAssignee } from '@/app/backlog/_helpers/backlog-item-utils';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import type { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import { SprintStatusEnum } from '@repo/types';
import { Button } from '@repo/ui/components/ui/button';
import { Card } from '@repo/ui/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@repo/ui/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Sparkles,
} from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import { BacklogProjectMark } from '@/app/backlog/_components/backlog-project-mark';
import { BACKLOG_SURFACE_SHADOW } from '@/app/backlog/_helpers/backlog-layout-storage';
import { sprintReportHref } from '@/app/sprints/_helpers/sprint-report-links';

/* eslint-disable no-unused-vars */
type BacklogSprintCardProps = {
  readonly sprint: Sprint;
  readonly items: DbWorkItem[];
  readonly issueCount: number;
  readonly isCollapsed: boolean;
  readonly isDragOver: boolean;
  readonly isManagerOrAdmin: boolean;
  readonly projects: DbProject[];
  readonly projectMembers: readonly BacklogAssignee[];
  readonly teamCapacities: readonly ProjectTeamMemberCapacity[];
  readonly capacityDisplay?: BacklogCapacityDisplayId;
  readonly onToggle: (sprintId: string) => void;
  readonly onCreateIssue: (sprintId: string) => void;
  readonly onEditSprint: (sprint: Sprint) => void;
  readonly onEstimateSprint: (sprint: Sprint) => void;
  readonly onStartSprint: (sprintId: string) => void;
  readonly onCompleteSprint: (sprintId: string) => void;
  readonly onSelectItem: (item: DbWorkItem) => void;
  readonly pendingSprintMoveIds?: ReadonlySet<string>;
  readonly onItemDragStart: (event: DragEvent, id: string) => void;
  readonly onDragOver: (event: DragEvent, targetId: string | null) => void;
  readonly onDragLeave: () => void;
  readonly onDrop: (event: DragEvent, targetId: string | null) => void;
};
/* eslint-enable no-unused-vars */

function openSprintSummaryReport(
  sprintId: string,
  tree?: {
    readonly projectKey?: string | null;
    readonly sprintSlug?: string | null;
  }
) {
  window.open(
    sprintReportHref(sprintId, 'backlog', tree),
    '_blank',
    'noopener,noreferrer'
  );
}

type SprintCardActionsProps = {
  readonly sprint: Sprint;
  readonly issueCount: number;
  readonly isManagerOrAdmin: boolean;
  // eslint-disable-next-line no-unused-vars -- callback signature
  readonly onCreateIssue: (sprintId: string) => void;
  // eslint-disable-next-line no-unused-vars -- callback signature
  readonly onEditSprint: (sprint: Sprint) => void;
  // eslint-disable-next-line no-unused-vars -- callback signature
  readonly onEstimateSprint: (sprint: Sprint) => void;
  // eslint-disable-next-line no-unused-vars -- callback signature
  readonly onStartSprint: (sprintId: string) => void;
  // eslint-disable-next-line no-unused-vars -- callback signature
  readonly onCompleteSprint: (sprintId: string) => void;
};

function SprintCardActions({
  sprint,
  issueCount,
  isManagerOrAdmin,
  onCreateIssue,
  onEditSprint,
  onEstimateSprint,
  onStartSprint,
  onCompleteSprint,
}: Readonly<SprintCardActionsProps>) {
  const showSummary =
    isManagerOrAdmin &&
    (sprint.status === SprintStatusEnum.Active ||
      sprint.status === SprintStatusEnum.Closed);
  const showStart =
    isManagerOrAdmin && sprint.status === SprintStatusEnum.Planned;
  const showComplete =
    isManagerOrAdmin && sprint.status === SprintStatusEnum.Active;

  return (
    <>
      <BacklogItemCount count={issueCount} />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-8 cursor-pointer"
            aria-label={`New work item in ${sprint.name}`}
            onClick={(event) => {
              event.stopPropagation();
              onCreateIssue(sprint.id);
            }}
          >
            <Plus className="size-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">New work item</TooltipContent>
      </Tooltip>

      {showSummary ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="size-8 cursor-pointer"
              aria-label="Summary report"
              onClick={(event) => {
                event.stopPropagation();
                openSprintSummaryReport(sprint.id, {
                  projectKey: sprint.project?.key,
                  sprintSlug: sprint.slug,
                });
              }}
            >
              <BarChart3 className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Summary report</TooltipContent>
        </Tooltip>
      ) : null}

      {showStart ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              className="size-8 cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700"
              aria-label="Start sprint"
              onClick={(event) => {
                event.stopPropagation();
                onStartSprint(sprint.id);
              }}
            >
              <Play className="size-3.5 fill-current" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Start sprint</TooltipContent>
        </Tooltip>
      ) : null}

      {showComplete ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              className="size-8 cursor-pointer bg-sky-600 text-white hover:bg-sky-700"
              aria-label="Complete sprint"
              onClick={(event) => {
                event.stopPropagation();
                onCompleteSprint(sprint.id);
              }}
            >
              <Check className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Complete sprint</TooltipContent>
        </Tooltip>
      ) : null}

      {isManagerOrAdmin ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 cursor-pointer"
              aria-label="Open Actions Menu"
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal className="size-4" />
              <span className="sr-only">Open menu</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              aria-label="Estimate with AI"
              onClick={() => onEstimateSprint(sprint)}
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Estimate with AI
            </DropdownMenuItem>
            <DropdownMenuItem
              aria-label="Edit Sprint"
              onClick={() => onEditSprint(sprint)}
            >
              <Pencil className="mr-2 h-4 w-4" />
              Edit Sprint
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </>
  );
}

export function BacklogSprintCard({
  sprint,
  items,
  issueCount,
  isCollapsed,
  isDragOver,
  isManagerOrAdmin,
  projects,
  projectMembers,
  teamCapacities,
  capacityDisplay = 'bar',
  onToggle,
  onCreateIssue,
  onEditSprint,
  onEstimateSprint,
  onStartSprint,
  onCompleteSprint,
  onSelectItem,
  pendingSprintMoveIds,
  onItemDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}: Readonly<BacklogSprintCardProps>) {
  const capacitySnapshot = useMemo(
    () =>
      computeSprintCapacity({
        projectId: sprint.project?.id,
        storyPoints: items.map((item) => item.story_points),
        teamMembers: teamCapacities,
      }),
    [items, sprint.project?.id, teamCapacities]
  );
  const sprintProject = useMemo(
    () => projects.find((project) => project.id === sprint.project?.id) ?? null,
    [projects, sprint.project?.id]
  );

  return (
    <Card
      className={cn(
        'bg-card border-border gap-0 overflow-hidden border py-0 ring-0 transition-all duration-200',
        BACKLOG_SURFACE_SHADOW
      )}
    >
      <div className="bg-card border-border flex flex-row items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 cursor-pointer"
            onClick={() => onToggle(sprint.id)}
          >
            {isCollapsed ? (
              <ChevronRight className="text-muted-foreground size-4" />
            ) : (
              <ChevronDown className="text-muted-foreground size-4" />
            )}
          </Button>

          <BacklogProjectMark project={sprintProject} />
          <BacklogSprintDetailsPopover
            sprint={sprint}
            capacitySnapshot={capacitySnapshot}
          />
          <BacklogSprintCapacitySummary
            snapshot={capacitySnapshot}
            mode={capacityDisplay}
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <SprintCardActions
            sprint={sprint}
            issueCount={issueCount}
            isManagerOrAdmin={isManagerOrAdmin}
            onCreateIssue={onCreateIssue}
            onEditSprint={onEditSprint}
            onEstimateSprint={onEstimateSprint}
            onStartSprint={onStartSprint}
            onCompleteSprint={onCompleteSprint}
          />
        </div>
      </div>

      {!isCollapsed ? (
        <BacklogDropZone
          items={items}
          projects={projects}
          projectMembers={projectMembers}
          targetId={sprint.id}
          isDragOver={isDragOver}
          minHeightClass="min-h-22.5"
          emptyMessage="Plan this sprint by dragging backlog items here"
          pendingSprintMoveIds={pendingSprintMoveIds}
          onSelectItem={onSelectItem}
          onItemDragStart={onItemDragStart}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        />
      ) : null}
    </Card>
  );
}
