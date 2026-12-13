'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@repo/ui/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@repo/ui/components/ui/sheet';
import { ExternalLink } from '@repo/ui/lib/icons';
import { formatDateTime, formatRelativeTime } from '@/app/_shared/utility';
import {
  IssueAssigneeChips,
  IssueLabelChips,
  IssueStateBadge,
  IssueSyncBadge,
} from '@/app/issues/_components/issue-badges';
import { IssueMarkdown } from '@/app/issues/_components/issue-markdown';
import type { IssueListItem } from '@/app/issues/_types/issues.types';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueDetailSheetProps = {
  readonly issue: IssueListItem | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
};
/* eslint-enable no-unused-vars */

function MetaRow({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="grid gap-1">
      <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
        {label}
      </dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export function IssueDetailSheet({
  issue,
  open,
  onOpenChange,
}: Readonly<IssueDetailSheetProps>) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        {issue ? (
          <>
            <SheetHeader className="space-y-3 border-b pb-4 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground font-mono text-sm">
                  #{issue.issue_number}
                </span>
                <IssueStateBadge state={issue.state} />
                <IssueSyncBadge status={issue.sync_status} />
              </div>
              <SheetTitle className="text-left text-lg leading-snug">
                {issue.title}
              </SheetTitle>
              <SheetDescription className="text-left">
                {issue.repo_owner}/{issue.repo_name}
                {issue.project?.key ? ` · ${issue.project.key}` : ''}
              </SheetDescription>
              <Button asChild size="sm" variant="outline" className="w-fit">
                <a
                  href={issue.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink data-icon="inline-start" />
                  Open on GitHub
                </a>
              </Button>
            </SheetHeader>

            <div className="grid gap-6 py-6">
              <dl className="grid gap-4 sm:grid-cols-2">
                <MetaRow label="Author">{issue.author_login ?? '—'}</MetaRow>
                <MetaRow label="Assignees">
                  <IssueAssigneeChips assignees={issue.assignees} limit={6} />
                </MetaRow>
                <MetaRow label="Updated">
                  {formatRelativeTime(issue.github_updated_at) ||
                    formatDateTime(issue.github_updated_at) ||
                    '—'}
                </MetaRow>
                <MetaRow label="Last synced">
                  {formatRelativeTime(issue.last_synced_at) ||
                    formatDateTime(issue.last_synced_at) ||
                    '—'}
                </MetaRow>
                <MetaRow label="Labels">
                  <IssueLabelChips labels={issue.labels} limit={12} />
                </MetaRow>
                {issue.project ? (
                  <MetaRow label="Project">
                    <Link
                      href={`/projects/${issue.project.key}`}
                      className="text-primary hover:underline"
                    >
                      {issue.project.name}
                    </Link>
                  </MetaRow>
                ) : null}
              </dl>

              <div className="grid gap-2">
                <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Description
                </h3>
                {issue.body?.trim() ? (
                  <IssueMarkdown content={issue.body} />
                ) : (
                  <p className="text-muted-foreground text-sm italic">
                    No description provided.
                  </p>
                )}
              </div>

              {issue.sync_error ? (
                <p className="text-destructive text-sm">{issue.sync_error}</p>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
