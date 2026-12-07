'use client';

import type { ReactNode } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { parseWorkItemLabels } from '@repo/types';
import { Button } from '@repo/ui/components/ui/button';
import { Badge } from '@repo/ui/components/ui/badge';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  FolderDot,
  Loader2,
} from '@repo/ui/lib/icons';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { formatDate } from '@/app/_shared/utility';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import { sprintReportHref } from '@/app/sprints/_helpers/sprint-report-links';
import { WorkItemStatusBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-status';
import { PriorityBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-priority';
import { WorkItemOverdueBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-overdue';
import { WorkItemTypeBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-type';
import { resolveWorkItemTypeDefFromProjects } from '@/app/work-items/_helpers/resolve-work-item-type-def-from-projects';
import { WorkItemLabelsTrain } from '@/app/work-items/_components/work-item-labels/work-item-labels-train';
import {
  RegistryRowActions,
  registryActionsHeader,
} from '@/components/registry-row-actions';
import type {
  DisplayRow,
  HierarchyRendererProps,
} from '@/app/work-items/_components/work-item-table/work-items-table-types';
import type { WorkItemWorkspaceProps } from '@/app/work-items/_components/work-items-workspace';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { isWorkItemOverdue } from '@/app/work-items/_helpers/work-item-due-date';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import { workItemDetailHref } from '@/app/work-items/_helpers/work-item-links';
import { resolveWorkItemDisplayKey } from '@/app/work-items/_helpers/work-item-key';
import { resolveWorkItemStateColumnModel } from '@/app/work-items/_helpers/work-item-state-column';
import { RegistryTitleCell } from '@/components/registry-title-cell';
import { UserAvatar } from '@/components/user-avatar';
import { useRealtime } from '@/components/realtime/realtime-provider';

const TITLE_INDENT_CLASS = ['pl-0', 'pl-4', 'pl-8', 'pl-12'] as const;

function HierarchyExpandIcon({
  isLoading,
  isExpanded,
}: Readonly<{ isLoading: boolean; isExpanded: boolean }>) {
  if (isLoading) {
    return <Loader2 className="size-4 animate-spin" />;
  }
  if (isExpanded) {
    return <ChevronDown className="size-4" />;
  }
  return <ChevronRight className="size-4" />;
}

const titleRenderer = ({
  row,
  fromProjectId,
  fromAssigneeId,
  projectKeysById,
  sprintSlugsById,
  isHierarchy,
  onToggleExpand,
}: HierarchyRendererProps & {
  fromProjectId?: string | null;
  fromAssigneeId?: string | null;
  projectKeysById: ReadonlyMap<string, string>;
  sprintSlugsById: ReadonlyMap<string, string>;
  isHierarchy: boolean;
  // eslint-disable-next-line no-unused-vars -- expand toggle callback
  onToggleExpand?: (workItemId: string) => void;
}) => {
  const { workItem, depth, canExpand, isExpanded, isLoading } = row.original;
  const indentClass =
    TITLE_INDENT_CLASS[Math.min(depth, TITLE_INDENT_CLASS.length - 1)] ??
    'pl-12';
  const projectKey =
    workItem.project?.key ??
    (workItem.project_id
      ? projectKeysById.get(workItem.project_id)
      : undefined);
  const sprintSlug =
    workItem.sprint?.slug ??
    (workItem.sprint_id ? sprintSlugsById.get(workItem.sprint_id) : undefined);
  const displayKey = resolveWorkItemDisplayKey(workItem, projectKey);

  return (
    <RegistryTitleCell
      className={indentClass}
      href={workItemDetailHref(workItem.id, {
        fromProjectId,
        fromAssigneeId,
        projectKey,
        workItemSlug: workItem.slug,
        sprintSlug,
      })}
      title={workItem.title}
      subtitle={
        displayKey ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="text-foreground/80 font-mono font-semibold">
              {displayKey}
            </span>
            <span aria-hidden="true">·</span>
            <span>Created {formatDate(workItem.created_at)}</span>
          </span>
        ) : (
          `Created ${formatDate(workItem.created_at)}`
        )
      }
      leading={
        isHierarchy ? (
          <div className="flex size-7 shrink-0 items-center justify-center">
            {canExpand ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-7 cursor-pointer"
                aria-label={
                  isExpanded ? 'Collapse subtasks' : 'Expand subtasks'
                }
                aria-expanded={isExpanded}
                disabled={isLoading}
                onClick={(event) => {
                  event.preventDefault();
                  onToggleExpand?.(workItem.id);
                }}
              >
                <HierarchyExpandIcon
                  isLoading={isLoading}
                  isExpanded={isExpanded}
                />
              </Button>
            ) : (
              <span className="size-7" aria-hidden />
            )}
          </div>
        ) : null
      }
    />
  );
};

function PersonCell({
  person,
  currentUserId,
  personId,
}: Readonly<{
  person: DbWorkItem['assignee'] | DbWorkItem['reporter'] | null | undefined;
  currentUserId?: string | null;
  personId?: string | null;
}>) {
  const name = person?.name ?? '—';
  const { isUserOnline } = useRealtime();
  const isSelf = Boolean(personId && personId === currentUserId);

  if (!person) {
    return <p className="text-muted-foreground font-medium">{name}</p>;
  }

  return (
    <div className="flex items-center gap-2">
      <UserAvatar
        name={person.name}
        imageUrl={person.profile_picture}
        title={name}
        isOnline={Boolean(personId && isUserOnline(personId))}
      />
      <div className="space-y-1">
        <p className="font-medium">{name}</p>
        {isSelf ? (
          <Badge variant="secondary" className="text-[10px]">
            You
          </Badge>
        ) : null}
      </div>
    </div>
  );
}

const assigneeRenderer = ({
  row,
  currentUserId,
}: HierarchyRendererProps & { currentUserId?: string | null }) => (
  <PersonCell
    person={row.original.workItem.assignee}
    currentUserId={currentUserId}
    personId={row.original.workItem.assignee_id}
  />
);

const reporterRenderer = ({
  row,
  currentUserId,
}: HierarchyRendererProps & { currentUserId?: string | null }) => (
  <PersonCell
    person={row.original.workItem.reporter}
    currentUserId={currentUserId}
    personId={row.original.workItem.reporter_id}
  />
);

const dueDateRenderer = ({ row }: HierarchyRendererProps) => {
  const { due_date: dueDate, status } = row.original.workItem;

  if (dueDate && isWorkItemOverdue(dueDate, status)) {
    return <WorkItemOverdueBadge dueDate={dueDate} />;
  }

  return <span className="text-muted-foreground">{formatDate(dueDate)}</span>;
};

function nameByIdMap(
  items: readonly { readonly id: string; readonly name: string }[]
): ReadonlyMap<string, string> {
  return new Map(items.map((item) => [item.id, item.name]));
}

function projectKeyByIdMap(
  items: readonly {
    readonly id: string;
    readonly key?: string | null;
  }[]
): ReadonlyMap<string, string> {
  const entries: Array<[string, string]> = [];
  for (const item of items) {
    const key = item.key?.trim();
    if (key) {
      entries.push([item.id, key]);
    }
  }
  return new Map(entries);
}

function nameFromMap(
  namesById: ReadonlyMap<string, string>,
  id: string | null | undefined
): string {
  if (!id) {
    return '—';
  }
  return namesById.get(id) ?? '—';
}

/** Badge for project / sprint cells. When `href` is set, opens in a new tab. */
function RelationBadge({
  href,
  label,
  icon,
}: Readonly<{
  href?: string;
  label: string;
  icon: ReactNode;
}>) {
  const content = (
    <>
      {icon}
      <TruncatedText className="max-w-36 text-xs">{label}</TruncatedText>
    </>
  );

  if (!href) {
    return (
      <Badge
        variant="secondary"
        className="inline-flex max-w-44 min-w-0 items-center gap-1"
      >
        {content}
      </Badge>
    );
  }

  return (
    <Badge asChild variant="secondary" className="max-w-44">
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-w-0 items-center gap-1"
        aria-label={`Open ${label} in a new tab`}
      >
        {content}
      </Link>
    </Badge>
  );
}

function ProjectCell({
  projectId,
  projectNamesById,
  projectKeysById,
}: Readonly<{
  projectId: string | null | undefined;
  projectNamesById: ReadonlyMap<string, string>;
  projectKeysById: ReadonlyMap<string, string>;
}>) {
  const name = nameFromMap(projectNamesById, projectId);
  if (!projectId || name === '—') {
    return <span className="text-muted-foreground">—</span>;
  }
  const projectKey = projectKeysById.get(projectId);
  return (
    <RelationBadge
      href={projectDetailHref(projectKey ?? projectId)}
      label={name}
      icon={<FolderDot data-icon="inline-start" />}
    />
  );
}

function SprintCell({
  sprintId,
  sprintNamesById,
  sprintSlugsById,
  projectKeysById,
  projectId,
  linkToReport,
}: Readonly<{
  sprintId: string | null | undefined;
  sprintNamesById: ReadonlyMap<string, string>;
  sprintSlugsById: ReadonlyMap<string, string>;
  projectKeysById: ReadonlyMap<string, string>;
  projectId?: string | null;
  /** Managers/admins can open sprint summary; members see a plain badge. */
  linkToReport: boolean;
}>) {
  const name = nameFromMap(sprintNamesById, sprintId);
  if (!sprintId || name === '—') {
    return <span className="text-muted-foreground">—</span>;
  }
  const projectKey = projectId ? projectKeysById.get(projectId) : undefined;
  const sprintSlug = sprintSlugsById.get(sprintId);
  return (
    <RelationBadge
      href={
        linkToReport
          ? sprintReportHref(sprintId, 'work-items', {
              projectKey,
              sprintSlug,
            })
          : undefined
      }
      label={name}
      icon={<Calendar data-icon="inline-start" />}
    />
  );
}

const actionsRenderer = ({
  row,
  isPending,
  isAdmin,
  isActiveView,
  openEditDialog,
  onArchive,
  onRestore,
  onPurge,
}: HierarchyRendererProps & {
  readonly isPending: boolean;
  readonly isAdmin: boolean;
  readonly isActiveView: boolean;
  // eslint-disable-next-line no-unused-vars -- edit dialog opener
  openEditDialog: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- archive opener
  onArchive: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- restore opener
  onRestore: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- purge opener
  onPurge: (workItem: DbWorkItem) => void;
}) => {
  const workItem = row.original.workItem;
  return (
    <RegistryRowActions
      isPending={isPending}
      isManagerOrAdmin
      isAdmin={isAdmin}
      isActiveView={isActiveView}
      canEdit
      canArchive
      onEdit={() => openEditDialog(workItem)}
      onArchive={() => onArchive(workItem)}
      onRestore={() => onRestore(workItem)}
      onPurge={() => onPurge(workItem)}
    />
  );
};

export function buildWorkItemColumns(options: {
  readonly lockedProjectId?: string;
  readonly lockedAssigneeId?: string;
  readonly isHierarchy: boolean;
  readonly currentUserId?: string | null;
  readonly isAdmin: boolean;
  /** When true, Sprint cells link to the summary report (manager+). */
  readonly canLinkSprintReport: boolean;
  readonly isActiveView: boolean;
  readonly isPending: boolean;
  readonly projects: WorkItemWorkspaceProps['projects'];
  readonly sprints: readonly Sprint[];
  // eslint-disable-next-line no-unused-vars -- expand toggle callback
  readonly onToggleExpand: (workItemId: string) => void;
  // eslint-disable-next-line no-unused-vars -- edit dialog opener
  readonly openEditDialog: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- archive opener
  readonly onArchive: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- restore opener
  readonly onRestore: (workItem: DbWorkItem) => void;
  // eslint-disable-next-line no-unused-vars -- purge opener
  readonly onPurge: (workItem: DbWorkItem) => void;
}): ColumnDef<DisplayRow>[] {
  const {
    lockedProjectId,
    lockedAssigneeId,
    isHierarchy,
    currentUserId,
    isAdmin,
    canLinkSprintReport,
    isActiveView,
    isPending,
    projects,
    sprints,
    onToggleExpand,
    openEditDialog,
    onArchive,
    onRestore,
    onPurge,
  } = options;

  const projectNamesById = nameByIdMap(projects);
  const projectKeysById = projectKeyByIdMap(projects);
  const sprintNamesById = nameByIdMap(sprints);
  const sprintSlugsById = new Map(
    sprints
      .filter((sprint) => Boolean(sprint.slug))
      .map((sprint) => [sprint.id, sprint.slug] as const)
  );

  const columns: ColumnDef<DisplayRow>[] = [
    {
      id: 'title',
      header: 'Title',
      cell: ({ row }) =>
        titleRenderer({
          row,
          fromProjectId: lockedProjectId,
          fromAssigneeId: lockedAssigneeId,
          projectKeysById,
          sprintSlugsById,
          isHierarchy,
          onToggleExpand,
        }),
    },
    {
      id: 'type',
      header: 'Type',
      cell: ({ row }) => {
        const workItem = row.original.workItem;
        return (
          <WorkItemTypeBadge
            type={workItem.type}
            projectId={workItem.project_id}
            typeDef={resolveWorkItemTypeDefFromProjects(
              projects,
              workItem.project_id,
              workItem.type
            )}
          />
        );
      },
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <WorkItemStatusBadge status={row.original.workItem.status} />
      ),
    },
    {
      id: 'state',
      header: 'State',
      cell: ({ row }) => {
        const workItem = row.original.workItem;
        const project = projects.find(
          (entry) => entry.id === workItem.project_id
        );
        const model = resolveWorkItemStateColumnModel({
          status: workItem.status,
          state: workItem.state,
          type: workItem.type,
          boardColumnId: workItem.board_column_id,
          workflowConfig: project?.workflow_config,
        });
        return (
          <WorkItemStatusBadge status={model.status} label={model.label} />
        );
      },
    },
    {
      id: 'priority',
      header: 'Priority',
      cell: ({ row }) => (
        <PriorityBadge priority={row.original.workItem.priority} />
      ),
    },
    {
      id: 'assignee',
      header: 'Assignee',
      cell: ({ row }) => assigneeRenderer({ row, currentUserId }),
    },
    {
      id: 'due_date',
      header: 'Due Date',
      cell: dueDateRenderer,
    },
  ];

  if (!lockedProjectId) {
    columns.push({
      id: 'project',
      header: 'Project',
      cell: ({ row }) => (
        <ProjectCell
          projectId={row.original.workItem.project_id}
          projectNamesById={projectNamesById}
          projectKeysById={projectKeysById}
        />
      ),
    });
  }

  columns.push(
    {
      id: 'sprint',
      header: 'Sprint',
      cell: ({ row }) => (
        <SprintCell
          sprintId={row.original.workItem.sprint_id}
          sprintNamesById={sprintNamesById}
          sprintSlugsById={sprintSlugsById}
          projectKeysById={projectKeysById}
          projectId={row.original.workItem.project_id}
          linkToReport={canLinkSprintReport}
        />
      ),
    },
    {
      id: 'reporter',
      header: 'Reporter',
      cell: ({ row }) => reporterRenderer({ row, currentUserId }),
    },
    {
      id: 'story_points',
      header: 'Story points',
      cell: ({ row }) => {
        const points = row.original.workItem.story_points;
        if (points == null) {
          return <span className="text-muted-foreground">—</span>;
        }
        return <span className="tabular-nums">{points}</span>;
      },
    },
    {
      id: 'labels',
      header: 'Labels',
      cell: ({ row }) => (
        <WorkItemLabelsTrain
          labels={parseWorkItemLabels(row.original.workItem.labels)}
        />
      ),
    },
    {
      id: 'actions',
      header: registryActionsHeader,
      cell: ({ row }) =>
        actionsRenderer({
          row,
          isPending,
          isAdmin,
          isActiveView,
          openEditDialog,
          onArchive,
          onRestore,
          onPurge,
        }),
    }
  );

  return columns;
}
