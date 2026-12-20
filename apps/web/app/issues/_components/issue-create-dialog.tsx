'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@repo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { Input } from '@repo/ui/components/ui/input';
import { Label } from '@repo/ui/components/ui/label';
import { Textarea } from '@repo/ui/components/ui/textarea';
import { toast } from '@repo/ui/components/ui/sonner';
import { splitCsv } from '@/app/issues/_helpers/csv';
import { createGithubIssue } from '@/app/issues/_services/issues.mutations.client';
import type { IssueListItem } from '@/app/issues/_types/issues.types';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueCreateDialogProps = {
  readonly open: boolean;
  readonly projectId: string;
  readonly projectLabel?: string | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated: (issue: IssueListItem) => void;
};
/* eslint-enable no-unused-vars */

export function IssueCreateDialog({
  open,
  projectId,
  projectLabel,
  onOpenChange,
  onCreated,
}: Readonly<IssueCreateDialogProps>) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [labels, setLabels] = useState('');
  const [assignees, setAssignees] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setTitle('');
    setBody('');
    setLabels('');
    setAssignees('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error('Title is required.');
      return;
    }

    setSaving(true);
    try {
      const issue = await createGithubIssue({
        projectId,
        title: trimmedTitle,
        body: body.trim() ? body : null,
        labels: splitCsv(labels),
        assignees: splitCsv(assignees),
      });
      toast.success(`Created issue #${issue.issue_number}`);
      reset();
      onOpenChange(false);
      onCreated(issue);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to create issue.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New GitHub issue</DialogTitle>
            <DialogDescription>
              Creates an issue on the bound repository
              {projectLabel ? ` for ${projectLabel}` : ''}. Authored as the
              GitHub App bot.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="issue-title">Title</Label>
            <Input
              id="issue-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Short summary"
              required
              maxLength={256}
              autoFocus
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="issue-body">Description</Label>
            <Textarea
              id="issue-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Optional Markdown body"
              rows={6}
            />
          </div>

          <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
            <div className="grid gap-2">
              <Label htmlFor="issue-labels">Labels</Label>
              <Input
                id="issue-labels"
                value={labels}
                onChange={(event) => setLabels(event.target.value)}
                placeholder="bug, triage"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="issue-assignees">Assignees</Label>
              <Input
                id="issue-assignees"
                value={assignees}
                onChange={(event) => setAssignees(event.target.value)}
                placeholder="octocat"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              {saving ? 'Creating…' : 'Create issue'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
