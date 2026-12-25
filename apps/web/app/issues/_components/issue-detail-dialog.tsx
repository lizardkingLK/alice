'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@repo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { toast } from '@repo/ui/components/ui/sonner';
import { ExternalLink } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import { formatDateTime, formatRelativeTime } from '@/app/_shared/utility';
import {
  IssueAssigneeChips,
  IssueLabelChips,
  IssueStateBadge,
  IssueSyncBadge,
} from '@/app/issues/_components/issue-badges';
import { IssueFormFields } from '@/app/issues/_components/issue-form-fields';
import { IssueMarkdown } from '@/app/issues/_components/issue-markdown';
import { splitCsv } from '@/app/issues/_helpers/csv';
import { issueWriteErrorMessage } from '@/app/issues/_helpers/issue-write-error';
import { updateGithubIssue } from '@/app/issues/_services/issues.mutations.client';
import type { IssueListItem } from '@/app/issues/_types/issues.types';
import { preventDismissForFloatingPortal } from '@/lib/dialog-outside-events';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueDetailDialogProps = {
  readonly issue: IssueListItem | null;
  readonly open: boolean;
  readonly canManage?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onUpdated?: (issue: IssueListItem) => void;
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

function labelsToCsv(issue: IssueListItem): string {
  return issue.labels.map((label) => label.name).join(', ');
}

function assigneeLogins(issue: IssueListItem): string[] {
  return issue.assignees.map((assignee) => assignee.login);
}

function IssueReadOnlyBody({ issue }: Readonly<{ issue: IssueListItem }>) {
  return (
    <>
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
    </>
  );
}

function IssueManageActions({
  issue,
  editing,
  saving,
  onEdit,
  onCancel,
  onSave,
  onToggleState,
}: Readonly<{
  issue: IssueListItem;
  editing: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onToggleState: () => void;
}>) {
  if (editing) {
    return (
      <>
        <Button type="button" size="sm" disabled={saving} onClick={onSave}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </>
    );
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={saving}
        onClick={onEdit}
      >
        Edit
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={saving}
        onClick={onToggleState}
      >
        {issue.state === 'open' ? 'Close' : 'Reopen'}
      </Button>
    </>
  );
}

export function IssueDetailDialog({
  issue,
  open,
  canManage = false,
  onOpenChange,
  onUpdated,
}: Readonly<IssueDetailDialogProps>) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [labels, setLabels] = useState('');
  const [assignees, setAssignees] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!issue) {
      return;
    }
    setEditing(false);
    setTitle(issue.title);
    setBody(issue.body ?? '');
    setLabels(labelsToCsv(issue));
    setAssignees(assigneeLogins(issue));
  }, [issue]);

  const handleSave = async () => {
    if (!issue) {
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error('Title is required.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateGithubIssue(issue.id, {
        title: trimmedTitle,
        body: body.trim() ? body : null,
        labels: splitCsv(labels),
        assignees,
      });
      toast.success(`Updated issue #${updated.issue_number}`);
      setEditing(false);
      onUpdated?.(updated);
    } catch (error) {
      toast.error(issueWriteErrorMessage(error, 'Failed to update issue.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleState = async () => {
    if (!issue) {
      return;
    }
    const nextState = issue.state === 'open' ? 'closed' : 'open';
    setSaving(true);
    try {
      const updated = await updateGithubIssue(issue.id, {
        state: nextState,
        stateReason: nextState === 'closed' ? 'completed' : null,
      });
      toast.success(
        nextState === 'closed'
          ? `Closed issue #${updated.issue_number}`
          : `Reopened issue #${updated.issue_number}`
      );
      onUpdated?.(updated);
    } catch (error) {
      toast.error(
        issueWriteErrorMessage(error, 'Failed to update issue state.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl'
        )}
        onPointerDownOutside={preventDismissForFloatingPortal}
        onInteractOutside={preventDismissForFloatingPortal}
        onFocusOutside={preventDismissForFloatingPortal}
      >
        {issue ? (
          <>
            <DialogHeader className="space-y-3 border-b p-4 pr-12 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground font-mono text-sm">
                  #{issue.issue_number}
                </span>
                <IssueStateBadge state={issue.state} />
                <IssueSyncBadge status={issue.sync_status} />
              </div>
              <DialogTitle className="text-left text-lg leading-snug">
                {editing ? `Edit issue #${issue.issue_number}` : issue.title}
              </DialogTitle>
              <DialogDescription className="text-left">
                {issue.repo_owner}/{issue.repo_name}
                {issue.project?.key ? ` · ${issue.project.key}` : ''}
              </DialogDescription>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" variant="outline">
                  <a
                    href={issue.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink data-icon="inline-start" />
                    Open on GitHub
                  </a>
                </Button>
                {canManage ? (
                  <IssueManageActions
                    issue={issue}
                    editing={editing}
                    saving={saving}
                    onEdit={() => setEditing(true)}
                    onCancel={() => {
                      setEditing(false);
                      setTitle(issue.title);
                      setBody(issue.body ?? '');
                      setLabels(labelsToCsv(issue));
                      setAssignees(assigneeLogins(issue));
                    }}
                    onSave={() => {
                      void handleSave();
                    }}
                    onToggleState={() => {
                      void handleToggleState();
                    }}
                  />
                ) : null}
              </div>
            </DialogHeader>

            <div className="grid gap-6 overflow-y-auto p-4">
              {editing ? (
                <IssueFormFields
                  idPrefix="edit-issue"
                  projectId={issue.project_id}
                  title={title}
                  body={body}
                  labels={labels}
                  assignees={assignees}
                  knownAssignees={issue.assignees}
                  bodyRows={10}
                  disabled={saving}
                  onTitleChange={setTitle}
                  onBodyChange={setBody}
                  onLabelsChange={setLabels}
                  onAssigneesChange={setAssignees}
                />
              ) : (
                <IssueReadOnlyBody issue={issue} />
              )}

              {issue.sync_error ? (
                <p className="text-destructive text-sm">{issue.sync_error}</p>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
