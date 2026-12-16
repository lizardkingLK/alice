'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@repo/ui/components/ui/button';
import { Input } from '@repo/ui/components/ui/input';
import { Label } from '@repo/ui/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@repo/ui/components/ui/sheet';
import { Textarea } from '@repo/ui/components/ui/textarea';
import { toast } from '@repo/ui/components/ui/sonner';
import { ExternalLink } from '@repo/ui/lib/icons';
import { formatDateTime, formatRelativeTime } from '@/app/_shared/utility';
import {
  IssueAssigneeChips,
  IssueLabelChips,
  IssueStateBadge,
  IssueSyncBadge,
} from '@/app/issues/_components/issue-badges';
import { IssueMarkdown } from '@/app/issues/_components/issue-markdown';
import { splitCsv } from '@/app/issues/_helpers/csv';
import { updateGithubIssue } from '@/app/issues/_services/issues.mutations.client';
import type { IssueListItem } from '@/app/issues/_types/issues.types';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueDetailSheetProps = {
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

function assigneesToCsv(issue: IssueListItem): string {
  return issue.assignees.map((assignee) => assignee.login).join(', ');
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

/* eslint-disable no-unused-vars -- callback prop types */
type IssueEditFormProps = {
  title: string;
  body: string;
  labels: string;
  assignees: string;
  onTitleChange: (value: string) => void;
  onBodyChange: (value: string) => void;
  onLabelsChange: (value: string) => void;
  onAssigneesChange: (value: string) => void;
};
/* eslint-enable no-unused-vars */

function IssueEditForm({
  title,
  body,
  labels,
  assignees,
  onTitleChange,
  onBodyChange,
  onLabelsChange,
  onAssigneesChange,
}: Readonly<IssueEditFormProps>) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="edit-issue-title">Title</Label>
        <Input
          id="edit-issue-title"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          maxLength={256}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="edit-issue-body">Description</Label>
        <Textarea
          id="edit-issue-body"
          value={body}
          onChange={(event) => onBodyChange(event.target.value)}
          rows={10}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        <div className="grid gap-2">
          <Label htmlFor="edit-issue-labels">Labels</Label>
          <Input
            id="edit-issue-labels"
            value={labels}
            onChange={(event) => onLabelsChange(event.target.value)}
            placeholder="bug, triage"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="edit-issue-assignees">Assignees</Label>
          <Input
            id="edit-issue-assignees"
            value={assignees}
            onChange={(event) => onAssigneesChange(event.target.value)}
            placeholder="octocat"
          />
        </div>
      </div>
    </div>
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

export function IssueDetailSheet({
  issue,
  open,
  canManage = false,
  onOpenChange,
  onUpdated,
}: Readonly<IssueDetailSheetProps>) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [labels, setLabels] = useState('');
  const [assignees, setAssignees] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!issue) {
      return;
    }
    setEditing(false);
    setTitle(issue.title);
    setBody(issue.body ?? '');
    setLabels(labelsToCsv(issue));
    setAssignees(assigneesToCsv(issue));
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
        assignees: splitCsv(assignees),
      });
      toast.success(`Updated issue #${updated.issue_number}`);
      setEditing(false);
      onUpdated?.(updated);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to update issue.'
      );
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
        error instanceof Error ? error.message : 'Failed to update issue state.'
      );
    } finally {
      setSaving(false);
    }
  };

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
              {editing ? null : (
                <SheetTitle className="text-left text-lg leading-snug">
                  {issue.title}
                </SheetTitle>
              )}
              <SheetDescription className="text-left">
                {issue.repo_owner}/{issue.repo_name}
                {issue.project?.key ? ` · ${issue.project.key}` : ''}
              </SheetDescription>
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
                      setAssignees(assigneesToCsv(issue));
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
            </SheetHeader>

            <div className="grid gap-6 py-6">
              {editing ? (
                <IssueEditForm
                  title={title}
                  body={body}
                  labels={labels}
                  assignees={assignees}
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
      </SheetContent>
    </Sheet>
  );
}
