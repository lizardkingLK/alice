'use client';

import type React from 'react';
import { Card } from '@repo/ui/components/ui/card';
import { Button } from '@repo/ui/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import { ChevronDown, ChevronRight, Plus } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import { BacklogDropZone } from '@/app/backlog/_components/backlog-drop-zone';
import { BacklogItemCount } from '@/app/backlog/_components/backlog-item-count';
import { BACKLOG_SURFACE_SHADOW } from '@/app/backlog/_helpers/backlog-layout-storage';
import type { BacklogAssignee } from '@/app/backlog/_helpers/backlog-item-utils';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import type { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';

/* eslint-disable no-unused-vars */
type BacklogPanelProps = {
  readonly items: DbWorkItem[];
  readonly projects: DbProject[];
  readonly projectMembers: readonly BacklogAssignee[];
  readonly isCollapsed: boolean;
  readonly isDragOver: boolean;
  readonly pendingSprintMoveIds?: ReadonlySet<string>;
  readonly onToggle: () => void;
  readonly onCreateIssue: () => void;
  readonly onSelectItem: (item: DbWorkItem) => void;
  readonly onItemDragStart: (event: React.DragEvent, id: string) => void;
  readonly onDragOver: (
    event: React.DragEvent,
    targetId: string | null
  ) => void;
  readonly onDragLeave: () => void;
  readonly onDrop: (event: React.DragEvent, targetId: string | null) => void;
};
/* eslint-enable no-unused-vars */

export function BacklogPanel({
  items,
  projects,
  projectMembers,
  isCollapsed,
  isDragOver,
  pendingSprintMoveIds,
  onToggle,
  onCreateIssue,
  onSelectItem,
  onItemDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}: Readonly<BacklogPanelProps>) {
  return (
    <Card
      className={cn(
        'bg-card border-border flex h-full min-h-0 flex-col gap-0 overflow-hidden border py-0 ring-0',
        BACKLOG_SURFACE_SHADOW
      )}
    >
      <div className="bg-card border-border flex shrink-0 flex-col justify-between gap-3 border-b px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            onClick={onToggle}
          >
            {isCollapsed ? (
              <ChevronRight className="text-muted-foreground h-4 w-4" />
            ) : (
              <ChevronDown className="text-muted-foreground h-4 w-4" />
            )}
          </Button>
          <div className="flex flex-col gap-0.5">
            <span className="text-foreground flex items-center gap-2 font-semibold">
              Backlog
            </span>
            <p className="text-muted-foreground text-xs">
              Unassigned to any active or planned sprint
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <BacklogItemCount count={items.length} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="size-8 cursor-pointer"
                aria-label="New work item in backlog"
                onClick={onCreateIssue}
              >
                <Plus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">New work item</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {!isCollapsed && (
        <BacklogDropZone
          items={items}
          projects={projects}
          projectMembers={projectMembers}
          targetId={null}
          isDragOver={isDragOver}
          minHeightClass="min-h-37.5 flex-1"
          emptyMessage="Backlog is empty"
          emptyPaddingClass="py-10"
          emptyIconClass="mb-2 h-6 w-6"
          pendingSprintMoveIds={pendingSprintMoveIds}
          showProjectLogo
          onSelectItem={onSelectItem}
          onItemDragStart={onItemDragStart}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        />
      )}
    </Card>
  );
}
