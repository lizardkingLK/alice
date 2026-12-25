'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@repo/ui/components/ui/button';
import { Input } from '@repo/ui/components/ui/input';
import { toast } from '@repo/ui/components/ui/sonner';
import {
  CircleAlert,
  CircleDot,
  Plus,
  RefreshCw,
  Search,
} from '@repo/ui/lib/icons';
import { RegistryTabSwitcher } from '@/components/registry-tab-switcher';
import { DismissibleError } from '@/components/dismissible-error';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import { usePaginationNavigation } from '@/hooks/use-pagination-navigation';
import { isAppRole, isManagerOrAdmin } from '@/lib/rbac/roles';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import { IssueCreateDialog } from '@/app/issues/_components/issue-create-dialog';
import { IssueDetailDialog } from '@/app/issues/_components/issue-detail-dialog';
import { IssuesTable } from '@/app/issues/_components/issues-table';
import { githubActionTitle } from '@/app/issues/_helpers/github-action-title';
import { useIssuesRealtime } from '@/app/issues/_hooks/use-issues-realtime';
import { syncProjectIssuesFromGithub } from '@/app/issues/_services/issues.mutations.client';
import type {
  IssueListItem,
  IssueState,
} from '@/app/issues/_types/issues.types';
import type { Project } from '@/app/projects/_services/projects.mutations.shared';

type IssueStateTab = 'all' | IssueState;

const STATE_TABS = [
  { id: 'all' as const, label: 'All', icon: CircleAlert },
  { id: 'open' as const, label: 'Open', icon: CircleDot },
  { id: 'closed' as const, label: 'Closed', icon: CircleDot },
];

type IssuesWorkspaceProps = {
  readonly issues: readonly IssueListItem[];
  readonly pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
  readonly projects: readonly Project[];
  readonly stateFilter: IssueStateTab;
  readonly search: string;
  readonly userRole: string;
  readonly error?: string | null;
  readonly effectiveProjectId?: string | null;
};

function projectHasGithub(project: Project | undefined): boolean {
  if (!project) {
    return false;
  }
  return Boolean(project.github_connection_id && project.github_repo);
}

export function IssuesWorkspace({
  issues,
  pagination,
  projects,
  stateFilter,
  search,
  userRole,
  error,
  effectiveProjectId,
}: Readonly<IssuesWorkspaceProps>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [selectedIssue, setSelectedIssue] = useState<IssueListItem | null>(
    null
  );
  const [syncing, setSyncing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const canManage = isManagerOrAdmin(isAppRole(userRole) ? userRole : null);
  const { handlePageChange, handleLimitChange } = usePaginationNavigation(
    pagination.totalPages,
    pagination.limit
  );
  const { searchQuery, setSearchQuery } = useDebouncedSearch(search);

  useIssuesRealtime({
    enabled: true,
    projectId: effectiveProjectId,
    onChange: () => {
      router.refresh();
    },
  });

  useEffect(() => {
    setSelectedIssue((current) => {
      if (!current) {
        return current;
      }
      return issues.find((issue) => issue.id === current.id) ?? current;
    });
  }, [issues]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === effectiveProjectId),
    [projects, effectiveProjectId]
  );
  const githubConfigured = projectHasGithub(selectedProject);
  const showUnboundEmpty =
    Boolean(effectiveProjectId) &&
    selectedProject &&
    !githubConfigured &&
    issues.length === 0 &&
    !error;

  const onTabChange = (tab: IssueStateTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'all') {
      params.delete('state');
    } else {
      params.set('state', tab);
    }
    params.set('page', '1');
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handleSync = async () => {
    if (!effectiveProjectId) {
      toast.error('Select a project before syncing GitHub issues.');
      return;
    }
    setSyncing(true);
    setActionError(null);
    try {
      const result = await syncProjectIssuesFromGithub(effectiveProjectId);
      toast.success(
        `Synced ${result.upserted} issue${result.upserted === 1 ? '' : 's'} from ${result.repo}`
      );
      router.refresh();
    } catch (syncError) {
      const message =
        syncError instanceof Error
          ? syncError.message
          : 'Failed to sync GitHub issues.';
      setActionError(message);
      toast.error(message);
    } finally {
      setSyncing(false);
    }
  };

  const emptyState = showUnboundEmpty ? (
    <div className="bg-muted/30 flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
      <p className="text-foreground text-sm font-medium">
        GitHub is not configured for this project
      </p>
      <p className="text-muted-foreground max-w-md text-sm">
        Bind a GitHub App connection and repository under Project Integrations
        to sync issues into Alice.
      </p>
      {selectedProject?.key ? (
        <Button asChild variant="outline" size="sm">
          <Link href={projectDetailHref(selectedProject.key, 'integrations')}>
            Open Integrations
          </Link>
        </Button>
      ) : null}
    </div>
  ) : (
    <div className="bg-muted/30 text-muted-foreground flex min-h-64 items-center justify-center rounded-lg border border-dashed text-sm">
      {stateFilter === 'all'
        ? 'No GitHub issues synced yet.'
        : `No ${stateFilter} issues found.`}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <DismissibleError
        message={actionError ?? error ?? null}
        onDismiss={() => setActionError(null)}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <RegistryTabSwitcher
          tabs={STATE_TABS}
          value={stateFilter}
          onChange={onTabChange}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-56 flex-1">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search issues…"
              className="pl-9"
            />
          </div>
          {canManage ? (
            <>
              <Button
                type="button"
                disabled={
                  !effectiveProjectId ||
                  !githubConfigured ||
                  syncing ||
                  isPending
                }
                onClick={() => setCreateOpen(true)}
                title={githubActionTitle(
                  'create',
                  effectiveProjectId,
                  githubConfigured
                )}
              >
                <Plus data-icon="inline-start" />
                New Issue
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  !effectiveProjectId ||
                  !githubConfigured ||
                  syncing ||
                  isPending
                }
                onClick={() => {
                  void handleSync();
                }}
                title={githubActionTitle(
                  'sync',
                  effectiveProjectId,
                  githubConfigured
                )}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={syncing ? 'animate-spin' : undefined}
                />
                Sync from GitHub
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <IssuesTable
        issues={issues}
        pagination={pagination}
        error={error}
        emptyState={emptyState}
        onRetry={() => router.refresh()}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        onSelectIssue={setSelectedIssue}
      />

      {canManage && effectiveProjectId ? (
        <IssueCreateDialog
          open={createOpen}
          projectId={effectiveProjectId}
          projectLabel={selectedProject?.name}
          onOpenChange={setCreateOpen}
          onCreated={(issue) => {
            setSelectedIssue(issue);
            router.refresh();
          }}
        />
      ) : null}

      <IssueDetailDialog
        issue={selectedIssue}
        open={selectedIssue != null}
        canManage={canManage}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedIssue(null);
          }
        }}
        onUpdated={(issue) => {
          setSelectedIssue(issue);
          router.refresh();
        }}
      />
    </div>
  );
}
