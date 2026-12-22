'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  type CellContext,
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Button } from '@repo/ui/components/ui/button';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { ExternalLink } from '@repo/ui/lib/icons';
import { DataTable } from '@/components/data-table';
import { Pagination } from '@/components/pagination';
import { formatRelativeTime } from '@/app/_shared/utility';
import {
  IssueAssigneeChips,
  IssueLabelChips,
  IssueStateBadge,
  IssueSyncBadge,
} from '@/app/issues/_components/issue-badges';
import type { IssueListItem } from '@/app/issues/_types/issues.types';

type IssuesTableProps = {
  readonly issues: readonly IssueListItem[];
  readonly pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
  readonly error?: string | null;
  readonly emptyState: ReactNode;
  readonly onRetry?: () => void;
  /* eslint-disable no-unused-vars -- callback prop types */
  readonly onPageChange: (page: number) => void;
  readonly onLimitChange: (limit: number) => void;
  readonly onSelectIssue: (issue: IssueListItem) => void;
  /* eslint-enable no-unused-vars */
};

function renderIssueNumberCell({ row }: CellContext<IssueListItem, unknown>) {
  return (
    <span className="text-muted-foreground font-mono text-sm">
      #{row.original.issue_number}
    </span>
  );
}

function renderIssueStateCell({ row }: CellContext<IssueListItem, unknown>) {
  return <IssueStateBadge state={row.original.state} />;
}

function renderIssueTitleCell({ row }: CellContext<IssueListItem, unknown>) {
  return (
    <TruncatedText className="max-w-md text-sm font-medium">
      {row.original.title}
    </TruncatedText>
  );
}

function renderIssueLabelsCell({ row }: CellContext<IssueListItem, unknown>) {
  return <IssueLabelChips labels={row.original.labels} />;
}

function renderIssueAssigneesCell({
  row,
}: CellContext<IssueListItem, unknown>) {
  return <IssueAssigneeChips assignees={row.original.assignees} />;
}

function renderIssueUpdatedCell({ row }: CellContext<IssueListItem, unknown>) {
  return (
    <span className="text-muted-foreground text-sm whitespace-nowrap">
      {formatRelativeTime(row.original.github_updated_at) || '—'}
    </span>
  );
}

function renderIssueSyncCell({ row }: CellContext<IssueListItem, unknown>) {
  return <IssueSyncBadge status={row.original.sync_status} />;
}

function renderIssueGithubCell({ row }: CellContext<IssueListItem, unknown>) {
  return (
    <Button asChild size="icon-sm" variant="ghost">
      <a
        href={row.original.html_url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open issue #${row.original.issue_number} on GitHub`}
        onClick={(event) => event.stopPropagation()}
      >
        <ExternalLink />
      </a>
    </Button>
  );
}

const ISSUE_COLUMNS: ColumnDef<IssueListItem>[] = [
  {
    id: 'number',
    header: '#',
    cell: renderIssueNumberCell,
  },
  {
    id: 'state',
    header: 'State',
    cell: renderIssueStateCell,
  },
  {
    id: 'title',
    header: 'Title',
    cell: renderIssueTitleCell,
  },
  {
    id: 'labels',
    header: 'Labels',
    cell: renderIssueLabelsCell,
  },
  {
    id: 'assignees',
    header: 'Assignees',
    cell: renderIssueAssigneesCell,
  },
  {
    id: 'updated',
    header: 'Updated',
    cell: renderIssueUpdatedCell,
  },
  {
    id: 'sync',
    header: 'Sync',
    cell: renderIssueSyncCell,
  },
  {
    id: 'github',
    header: '',
    cell: renderIssueGithubCell,
  },
];

export function IssuesTable({
  issues,
  pagination,
  error,
  emptyState,
  onRetry,
  onPageChange,
  onLimitChange,
  onSelectIssue,
}: Readonly<IssuesTableProps>) {
  // TanStack resets page index when `data` identity changes. A fresh copy each
  // render re-triggers that reset and can freeze the tab after the first click.
  const tableData = useMemo(() => [...issues], [issues]);
  const [coreRowModel] = useState(() => getCoreRowModel());

  const table = useReactTable({
    data: tableData,
    columns: ISSUE_COLUMNS,
    getCoreRowModel: coreRowModel,
    getRowId: (row) => row.id,
    autoResetPageIndex: false,
    manualPagination: true,
  });

  if (error) {
    return (
      <div className="border-destructive/40 bg-destructive/5 flex min-h-48 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center">
        <p className="text-destructive text-sm">{error}</p>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </div>
    );
  }

  if (issues.length === 0) {
    return <>{emptyState}</>;
  }

  return (
    <div className="space-y-4">
      <DataTable
        table={table}
        columnCount={ISSUE_COLUMNS.length}
        emptyState={emptyState}
        rowClassName="cursor-pointer"
        getRowProps={(row) => ({
          onClick: () => onSelectIssue(row.original),
        })}
      />
      <Pagination
        page={pagination.page}
        limit={pagination.limit}
        totalCount={pagination.totalCount}
        totalPages={pagination.totalPages}
        onPageChange={onPageChange}
        onLimitChange={onLimitChange}
        label="issues"
      />
    </div>
  );
}
