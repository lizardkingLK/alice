'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import {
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
  const columns = useMemo<ColumnDef<IssueListItem>[]>(
    () => [
      {
        id: 'number',
        header: '#',
        cell: ({ row }) => (
          <span className="text-muted-foreground font-mono text-sm">
            #{row.original.issue_number}
          </span>
        ),
      },
      {
        id: 'state',
        header: 'State',
        cell: ({ row }) => <IssueStateBadge state={row.original.state} />,
      },
      {
        id: 'title',
        header: 'Title',
        cell: ({ row }) => (
          <TruncatedText className="max-w-md text-sm font-medium">
            {row.original.title}
          </TruncatedText>
        ),
      },
      {
        id: 'labels',
        header: 'Labels',
        cell: ({ row }) => <IssueLabelChips labels={row.original.labels} />,
      },
      {
        id: 'assignees',
        header: 'Assignees',
        cell: ({ row }) => (
          <IssueAssigneeChips assignees={row.original.assignees} />
        ),
      },
      {
        id: 'updated',
        header: 'Updated',
        cell: ({ row }) => (
          <span className="text-muted-foreground text-sm whitespace-nowrap">
            {formatRelativeTime(row.original.github_updated_at) || '—'}
          </span>
        ),
      },
      {
        id: 'sync',
        header: 'Sync',
        cell: ({ row }) => <IssueSyncBadge status={row.original.sync_status} />,
      },
      {
        id: 'github',
        header: '',
        cell: ({ row }) => (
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
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: [...issues],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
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
        columnCount={columns.length}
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
