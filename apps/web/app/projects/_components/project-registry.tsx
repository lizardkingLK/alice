'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import {
  type CellContext,
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { usePaginationNavigation } from '@/hooks/use-pagination-navigation';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui/components/ui/card';
import { Button } from '@repo/ui/components/ui/button';
import { Badge } from '@repo/ui/components/ui/badge';
import { Input } from '@repo/ui/components/ui/input';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@repo/ui/components/ui/avatar';
import { ProjectForm } from '@/app/projects/_components/project-form';
import {
  softDeleteProject as clientSoftDeleteProject,
  restoreProject as clientRestoreProject,
  hardDeleteProject as clientHardDeleteProject,
  type Project,
} from '@/app/projects/_services/projects.mutations.client';
import { invalidateProjectDropdownCache } from '@/app/projects/_services/projects.cache.actions.server';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import {
  ProjectStatusEnum,
  PROJECT_STATUS_TABS,
  type ProjectStatusTab,
} from '@/app/projects/_helpers/project-status';
import { useOptimisticLock } from '@/components/optimistic-lock/optimistic-lock-provider';
import {
  runAcceptedDestructiveAction,
  runLockedAcceptedDestructiveAction,
} from '@/lib/api/run-accepted-destructive-action';
import {
  runRegistryLockedAction,
  type RunLockedMutationOptions,
} from '@/lib/optimistic-lock/run-locked-mutation';
import {
  Folder,
  Calendar,
  Shield,
  Plus,
  Search,
  Network,
  FolderOpen,
} from '@repo/ui/lib/icons';
import { Pagination } from '@/components/pagination';
import { DataTable } from '@/components/data-table';
import { DismissibleError } from '@/components/dismissible-error';
import { RegistryConfirmDialog } from '@/components/registry-confirm-dialog';
import {
  RegistryRowActions,
  registryActionsHeader,
} from '@/components/registry-row-actions';
import { RegistryTabSwitcher } from '@/components/registry-tab-switcher';
import { UserRoleEnum } from '@repo/types';
import type { User } from '@/app/users/_services/users.mutations.client';
import { cn } from '@repo/ui/lib/utils';
import { formatMonthYear } from '@/app/_shared/utility';
import { replaceEntityInList } from '@/lib/replace-entity-in-list';

interface ProjectRegistryProps {
  readonly projects: Project[];
  readonly totalCount: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
  readonly tab: ProjectStatusTab;
  readonly search: string;
  readonly users: User[];
  readonly currentUserId?: string | null;
  readonly currentUserRole?: string | null;
}

function formatTimeline(startDate?: string | null, endDate?: string | null) {
  if (!startDate && !endDate) return 'No timeline';
  const startStr = startDate ? formatMonthYear(startDate) : 'Start';
  const endStr = endDate ? formatMonthYear(endDate) : 'End';
  return `${startStr} - ${endStr}`;
}

/* eslint-disable no-unused-vars */
interface ProjectTableMeta {
  readonly currentUserId?: string | null;
  readonly isPending: boolean;
  readonly tab: ProjectStatusTab;
  readonly isManagerOrAdmin: boolean;
  readonly isAdmin: boolean;
  readonly onEdit: (proj: Project) => void;
  readonly onRestore: (proj: Project) => void;
  readonly onSoftDelete: (proj: Project) => void;
  readonly onHardDelete: (proj: Project) => void;
}

type ProjectCellRenderer = (
  context: CellContext<Project, unknown>
) => ReactNode;
/* eslint-enable no-unused-vars */

function getProjectTableMeta(table: CellContext<Project, unknown>['table']) {
  return table.options.meta as ProjectTableMeta;
}

function ProjectNameCell({ proj }: Readonly<{ proj: Project }>) {
  const teamCount = proj.team_count ?? 0;
  const keyLetters = proj.key.slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center gap-3">
      <Link
        href={projectDetailHref(proj.key)}
        className="group/row flex min-w-0 flex-1 items-center gap-3 transition-opacity hover:opacity-85"
      >
        <Avatar
          size="sm"
          className="border-primary/20 size-9 border shadow-sm transition-all duration-300 group-hover/row:scale-105"
          title={proj.name}
        >
          {proj.logo_url ? (
            <AvatarImage src={proj.logo_url} alt={`${proj.name} logo`} />
          ) : null}
          <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
            {keyLetters}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="text-foreground group-hover/row:text-primary flex min-w-0 items-center gap-2 text-sm font-semibold transition-colors">
            <TruncatedText className="min-w-0">{proj.name}</TruncatedText>
            {proj.status === ProjectStatusEnum.archived ? (
              <Badge
                variant="outline"
                className="shrink-0 border-amber-500/20 bg-amber-500/10 text-[9px] text-amber-600 uppercase"
              >
                Archived
              </Badge>
            ) : null}
          </div>
          {proj.description ? (
            <TruncatedText className="text-muted-foreground mt-0.5 block text-[11px]">
              {proj.description}
            </TruncatedText>
          ) : null}
        </div>
      </Link>

      <Badge
        variant="secondary"
        className="shrink-0 px-2 text-[10px] font-medium"
        asChild
      >
        <Link
          href={projectDetailHref(proj.key, 'teams')}
          className="inline-flex items-center gap-1"
        >
          <Network className="size-3" />
          {teamCount} {teamCount === 1 ? 'team' : 'teams'}
        </Link>
      </Badge>
    </div>
  );
}

function ProjectOwnerCell({
  proj,
  currentUserId,
}: Readonly<{ proj: Project; currentUserId?: string | null }>) {
  const ownerName = proj.owner?.name ?? 'Unknown Owner';
  const ownerEmail = proj.owner?.email ?? '';
  const isOwnerSelf = proj.owner_id === currentUserId;

  return (
    <span className="text-muted-foreground flex items-center gap-1 text-xs">
      <Shield className="h-3 w-3 shrink-0" />
      <span className="truncate">
        <strong className="text-foreground font-semibold">{ownerName}</strong>
        {ownerEmail ? ` (${ownerEmail})` : null}
      </span>
      {isOwnerSelf ? (
        <span className="bg-primary/25 border-primary/30 text-primary py-0.2 ml-1.5 shrink-0 rounded-full border px-1.5 text-[9px] font-semibold tracking-normal uppercase">
          You
        </span>
      ) : null}
    </span>
  );
}

const CELL_RENDERERS: Record<string, ProjectCellRenderer> = {
  project: ({ row }) => <ProjectNameCell proj={row.original} />,
  owner: ({ row, table }) => (
    <ProjectOwnerCell
      proj={row.original}
      currentUserId={getProjectTableMeta(table).currentUserId}
    />
  ),
  timeline: ({ row }) => (
    <span className="text-muted-foreground flex items-center gap-1 text-xs">
      <Calendar className="h-3 w-3 shrink-0" />
      <span className="truncate">
        {formatTimeline(row.original.start_date, row.original.end_date)}
      </span>
    </span>
  ),
  actions: ({ row, table }) => {
    const meta = getProjectTableMeta(table);
    const proj = row.original;
    return (
      <RegistryRowActions
        isPending={meta.isPending}
        isManagerOrAdmin={meta.isManagerOrAdmin}
        isAdmin={meta.isAdmin}
        isActiveView={meta.tab === ProjectStatusEnum.active}
        onEdit={() => meta.onEdit(proj)}
        onRestore={() => meta.onRestore(proj)}
        onArchive={() => meta.onSoftDelete(proj)}
        onPurge={() => meta.onHardDelete(proj)}
      />
    );
  },
};

const PROJECT_COLUMNS: ColumnDef<Project>[] = [
  { id: 'project', header: 'Project', cell: CELL_RENDERERS.project },
  { id: 'owner', header: 'Owner', cell: CELL_RENDERERS.owner },
  { id: 'timeline', header: 'Timeline', cell: CELL_RENDERERS.timeline },
  {
    id: 'actions',
    header: registryActionsHeader,
    cell: CELL_RENDERERS.actions,
  },
];

async function runSoftArchive(params: {
  readonly project: Project;
  readonly handleMutationError: RunLockedMutationOptions<unknown>['handleMutationError'];
  readonly currentUserId?: string | null;
  // eslint-disable-next-line no-unused-vars -- callback option bag
  readonly onError: (message: string) => void;
}): Promise<boolean> {
  const { project, handleMutationError, currentUserId, onError } = params;
  return runLockedAcceptedDestructiveAction({
    mutate: () => clientSoftDeleteProject(project.id, project.updated_at),
    handleMutationError,
    entityType: 'project',
    entityId: project.id,
    expectedUpdatedAt: project.updated_at,
    pendingFields: { status: ProjectStatusEnum.archived },
    currentUserId,
    onError,
    failureFallback: 'Failed to soft delete project.',
  });
}

async function runHardPurge(params: {
  readonly projectId: string;
  // eslint-disable-next-line no-unused-vars -- callback option bag
  readonly onError: (message: string) => void;
}): Promise<boolean> {
  return runAcceptedDestructiveAction({
    mutate: () => clientHardDeleteProject(params.projectId),
    onError: params.onError,
    failureFallback: 'Failed to hard delete project.',
  });
}

function AddProjectOverlay({
  users,
  currentUserId,
  isMaximized,
  isWide,
  onMaximizedChange,
  onWideChange,
  onClose,
  onSuccess,
}: Readonly<{
  users: ProjectRegistryProps['users'];
  currentUserId?: string | null;
  isMaximized: boolean;
  isWide: boolean;
  // eslint-disable-next-line no-unused-vars
  onMaximizedChange: (maximized: boolean) => void;
  // eslint-disable-next-line no-unused-vars
  onWideChange: (wide: boolean) => void;
  onClose: () => void;
  onSuccess: () => void;
}>) {
  let shellClassName =
    'zoom-in-95 max-h-[calc(100vh-2rem)] overflow-y-auto p-1 max-w-xl';
  if (isMaximized) {
    shellClassName = 'h-full max-h-none max-w-none overflow-hidden p-0';
  } else if (isWide) {
    shellClassName =
      'zoom-in-95 max-h-[calc(100vh-2rem)] overflow-y-auto p-1 max-w-2xl';
  }

  return (
    <div
      className={cn(
        'animate-in fade-in fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm duration-200',
        isMaximized
          ? 'items-stretch justify-stretch p-0'
          : 'items-center justify-center p-4'
      )}
    >
      <div
        className={cn(
          'animate-in fade-in no-scrollbar w-full transition-all duration-300',
          shellClassName
        )}
      >
        <ProjectForm
          users={users}
          currentUserId={currentUserId}
          onMaximizedChange={onMaximizedChange}
          onClose={onClose}
          onSuccess={onSuccess}
          onJiraImportToggle={onWideChange}
        />
      </div>
    </div>
  );
}

export function ProjectRegistry({
  projects,
  totalCount,
  page,
  limit,
  totalPages,
  tab,
  search,
  users,
  currentUserId,
  currentUserRole,
}: Readonly<ProjectRegistryProps>) {
  const {
    handlePageChange,
    handleLimitChange,
    pathname,
    router,
    searchParams,
  } = usePaginationNavigation(totalPages, limit);

  const { searchQuery, setSearchQuery } = useDebouncedSearch(search);
  const { handleMutationError } = useOptimisticLock();
  const [isAddProjectOpen, setIsAddProjectOpen] = useState(false);
  const [isAddWide, setIsAddWide] = useState(false);
  const [isAddMaximized, setIsAddMaximized] = useState(true);
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleteMode, setDeleteMode] = useState<'soft' | 'hard'>('soft');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [localProjects, setLocalProjects] = useState(projects);

  useEffect(() => {
    setLocalProjects(projects);
  }, [projects]);

  const isManagerOrAdmin =
    currentUserRole === UserRoleEnum.admin ||
    currentUserRole === UserRoleEnum.manager;
  const isAdmin = currentUserRole === UserRoleEnum.admin;
  const isSoftDelete = deleteMode === 'soft';

  // Deep link from access-request grant dialog: /projects?create=1
  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    const createFlag = searchParams.get('create');
    if (createFlag !== '1' && createFlag !== 'true') {
      return;
    }
    setProjectToEdit(null);
    setIsAddProjectOpen(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('create');
    const nextQuery = params.toString();
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, {
      scroll: false,
    });
  }, [isAdmin, pathname, router, searchParams]);

  const handleTabChange = (newTab: ProjectStatusTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', newTab);
    params.set('page', '1');
    router.push(`${pathname}?${params.toString()}`);
  };

  const handleSoftDelete = useCallback((proj: Project) => {
    setProjectToDelete(proj);
    setDeleteMode('soft');
    setError(null);
  }, []);

  const handleHardDelete = useCallback((proj: Project) => {
    setProjectToDelete(proj);
    setDeleteMode('hard');
    setError(null);
  }, []);

  const handleRestore = useCallback(
    (proj: Project) => {
      setError(null);
      startTransition(async () => {
        await runRegistryLockedAction({
          mutate: () => clientRestoreProject(proj.id, proj.updated_at),
          handleMutationError,
          entityType: 'project',
          entityId: proj.id,
          expectedUpdatedAt: proj.updated_at,
          pendingFields: { status: ProjectStatusEnum.active },
          currentUserId,
          failureFallback: 'Failed to restore project.',
          onError: setError,
          onSuccess: async () => {
            try {
              await invalidateProjectDropdownCache();
            } catch {
              // Best-effort cache invalidation before refresh.
            }
            router.refresh();
          },
        });
      });
    },
    [currentUserId, handleMutationError, router]
  );

  const openEdit = useCallback((proj: Project) => {
    setProjectToEdit(proj);
  }, []);

  const confirmDelete = () => {
    if (!projectToDelete) return;

    startTransition(async () => {
      const ok = isSoftDelete
        ? await runSoftArchive({
            project: projectToDelete,
            handleMutationError,
            currentUserId,
            onError: setError,
          })
        : await runHardPurge({
            projectId: projectToDelete.id,
            onError: setError,
          });
      if (!ok) {
        return;
      }

      setProjectToDelete(null);
      setError(null);
      await invalidateProjectDropdownCache().catch(() => {});
      router.refresh();
    });
  };

  const columns = useMemo(() => PROJECT_COLUMNS, []);

  const handleProjectUpdated = useCallback((updated: Project) => {
    setLocalProjects((previous) => replaceEntityInList(previous, updated));
  }, []);

  const table = useReactTable({
    data: localProjects,
    columns,
    getCoreRowModel: getCoreRowModel(),
    meta: {
      currentUserId,
      isPending,
      tab,
      isManagerOrAdmin,
      isAdmin,
      onEdit: openEdit,
      onRestore: handleRestore,
      onSoftDelete: handleSoftDelete,
      onHardDelete: handleHardDelete,
    } satisfies ProjectTableMeta,
  });

  return (
    <div className="space-y-6">
      <DismissibleError message={error} onDismiss={() => setError(null)} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            type="text"
            placeholder="Search projects by name, key, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-background/50 h-10 py-2 pr-4 pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <RegistryTabSwitcher
            tabs={PROJECT_STATUS_TABS}
            value={tab}
            onChange={handleTabChange}
          />

          {isAdmin ? (
            <Button
              onClick={() => {
                setProjectToEdit(null);
                setIsAddProjectOpen(true);
              }}
              className="flex h-10 shrink-0 items-center justify-center px-6 text-xs font-semibold shadow-md duration-300 hover:shadow-lg"
            >
              <Plus className="mr-1.5 h-4 w-4 shrink-0" />
              Add Project
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="border-border bg-card/50 backdrop-blur-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Folder className="text-primary h-5 w-5" />
            Projects Registry
          </CardTitle>
          <CardDescription className="text-muted-foreground text-sm">
            {tab === ProjectStatusEnum.active
              ? 'View and manage active software project workspaces.'
              : 'Restore soft-deleted projects, or permanently delete them from the database.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            table={table}
            columnCount={columns.length}
            rowClassName="hover:bg-accent/40 h-16"
            emptyState={
              <div className="flex flex-col items-center justify-center gap-2">
                <FolderOpen className="text-muted-foreground/50 h-8 w-8 stroke-1" />
                <p>No projects found matching the criteria.</p>
              </div>
            }
          />

          <Pagination
            totalCount={totalCount}
            page={page}
            limit={limit}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            onLimitChange={handleLimitChange}
            label="projects"
          />
        </CardContent>
      </Card>

      {isAddProjectOpen ? (
        <AddProjectOverlay
          users={users}
          currentUserId={currentUserId}
          isMaximized={isAddMaximized}
          isWide={isAddWide}
          onMaximizedChange={setIsAddMaximized}
          onWideChange={setIsAddWide}
          onClose={() => {
            setIsAddProjectOpen(false);
            setIsAddWide(false);
            setIsAddMaximized(true);
          }}
          onSuccess={() => {
            setIsAddProjectOpen(false);
            setIsAddWide(false);
            setIsAddMaximized(true);
            router.refresh();
          }}
        />
      ) : null}

      {projectToEdit ? (
        <div className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm duration-200">
          <div
            className={cn(
              'animate-in fade-in zoom-in-95 no-scrollbar max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto p-1 duration-200'
            )}
          >
            <ProjectForm
              users={users}
              projectToEdit={projectToEdit}
              onClose={() => setProjectToEdit(null)}
              onProjectUpdated={handleProjectUpdated}
              onSuccess={() => {
                setProjectToEdit(null);
              }}
            />
          </div>
        </div>
      ) : null}

      {projectToDelete ? (
        <RegistryConfirmDialog
          title={
            isSoftDelete ? 'Archive Project' : 'Permanently Delete Project'
          }
          subject={`${projectToDelete.name} (${projectToDelete.key})`}
          detail={
            isSoftDelete
              ? 'It will be hidden from the active projects list, but can be restored later from the Archived tab.'
              : 'Warning: This action is irreversible. All issues, sprints, and comments associated with this project will be permanently destroyed.'
          }
          confirmLabel={isSoftDelete ? 'Archive Project' : 'Delete Permanently'}
          pendingLabel="Deleting..."
          isPending={isPending}
          isSoft={isSoftDelete}
          onCancel={() => setProjectToDelete(null)}
          onConfirm={confirmDelete}
        />
      ) : null}
    </div>
  );
}
