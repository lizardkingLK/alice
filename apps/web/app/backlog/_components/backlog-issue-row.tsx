'use client';

import { useMemo, type DragEvent } from 'react';
import { PriorityBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-priority';
import { WorkItemStatusBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-status';
import { WorkItemTypeBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-type';
import { resolveWorkItemTypeDefFromProjects } from '@/app/work-items/_helpers/resolve-work-item-type-def-from-projects';
import {
  resolveBacklogAssigneeAvatar,
  type BacklogAssignee,
} from '@/app/backlog/_helpers/backlog-item-utils';
import { BacklogProjectMark } from '@/app/backlog/_components/backlog-project-mark';
import { resolveWorkItemDisplayKey } from '@/app/work-items/_helpers/work-item-key';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import type { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';
import { UserAvatar } from '@/components/user-avatar';
import { useRealtime } from '@/components/realtime/realtime-provider';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { cn } from '@repo/ui/lib/utils';
import { GripVertical } from '@repo/ui/lib/icons';

/* eslint-disable no-unused-vars */
type BacklogIssueRowProps = {
  readonly item: DbWorkItem;
  readonly projects: DbProject[];
  readonly projectMembers: readonly BacklogAssignee[];
  /** True while a sprint-placement flush is still in flight. */
  readonly isPending?: boolean;
  /** Show project logo / initials before the type badge (multi-project backlog). */
  readonly showProjectLogo?: boolean;
  readonly onSelect: (item: DbWorkItem) => void;
  readonly onDragStart: (event: DragEvent, id: string) => void;
};
/* eslint-enable no-unused-vars */

export function BacklogIssueRow({
  item,
  projects,
  projectMembers,
  isPending = false,
  showProjectLogo = false,
  onSelect,
  onDragStart,
}: Readonly<BacklogIssueRowProps>) {
  const { isUserOnline } = useRealtime();
  const project = useMemo(
    () => projects.find((p) => p.id === item.project_id) ?? null,
    [item.project_id, projects]
  );
  const displayKey = resolveWorkItemDisplayKey(item, project?.key);
  const membersById = useMemo(
    () => new Map(projectMembers.map((member) => [member.id, member])),
    [projectMembers]
  );
  const avatarUrl = resolveBacklogAssigneeAvatar(item, membersById);

  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => onDragStart(e, item.id)}
      onClick={() => onSelect(item)}
      className={cn(
        'group border-border relative flex min-h-14 w-full min-w-0 flex-col gap-3 rounded-lg border px-4 py-3.5 text-left font-normal',
        'bg-card hover:bg-muted/20 hover:border-primary/30 cursor-grab active:cursor-grabbing',
        'shadow-sm transition-all duration-150',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-hidden',
        '@md/backlog-pane:flex-row @md/backlog-pane:items-center @md/backlog-pane:justify-between @md/backlog-pane:gap-3',
        isPending && 'opacity-70'
      )}
      aria-busy={isPending || undefined}
    >
      <div className="flex min-w-0 items-center gap-2">
        <div className="text-muted-foreground/40 group-hover:text-muted-foreground/70 shrink-0 transition-colors">
          <GripVertical className="size-4" />
        </div>

        {showProjectLogo ? (
          <BacklogProjectMark project={project} sizeClassName="size-5" />
        ) : null}

        <WorkItemTypeBadge
          type={item.type}
          compact
          projectId={item.project_id}
          typeDef={resolveWorkItemTypeDefFromProjects(
            projects,
            item.project_id,
            item.type
          )}
        />

        {displayKey ? (
          <span className="text-muted-foreground shrink-0 font-mono text-xs font-semibold tracking-tight">
            {displayKey}
          </span>
        ) : null}

        <TruncatedText className="text-foreground group-hover:text-primary min-w-0 pl-1 text-sm font-medium transition-colors">
          {item.title}
        </TruncatedText>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-end @md/backlog-pane:self-auto">
        <WorkItemStatusBadge status={item.status} />
        <PriorityBadge priority={item.priority} />
        <UserAvatar
          name={item.assignee?.name}
          imageUrl={avatarUrl}
          title={item.assignee?.name ?? 'Unassigned'}
          isOnline={Boolean(item.assignee_id && isUserOnline(item.assignee_id))}
        />
      </div>
    </button>
  );
}
