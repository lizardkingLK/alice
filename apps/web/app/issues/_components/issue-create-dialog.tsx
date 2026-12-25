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
import { toast } from '@repo/ui/components/ui/sonner';
import { IssueFormFields } from '@/app/issues/_components/issue-form-fields';
import { splitCsv } from '@/app/issues/_helpers/csv';
import { issueWriteErrorMessage } from '@/app/issues/_helpers/issue-write-error';
import { createGithubIssue } from '@/app/issues/_services/issues.mutations.client';
import type { IssueListItem } from '@/app/issues/_types/issues.types';
import { preventDismissForFloatingPortal } from '@/lib/dialog-outside-events';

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
  const [assignees, setAssignees] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setTitle('');
    setBody('');
    setLabels('');
    setAssignees([]);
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
        assignees,
      });
      toast.success(`Created issue #${issue.issue_number}`);
      reset();
      onOpenChange(false);
      onCreated(issue);
    } catch (error) {
      toast.error(issueWriteErrorMessage(error, 'Failed to create issue.'));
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
      <DialogContent
        className="sm:max-w-lg"
        onPointerDownOutside={preventDismissForFloatingPortal}
        onInteractOutside={preventDismissForFloatingPortal}
        onFocusOutside={preventDismissForFloatingPortal}
      >
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New GitHub issue</DialogTitle>
            <DialogDescription>
              Creates an issue on the bound repository
              {projectLabel ? ` for ${projectLabel}` : ''}. Authored as the
              GitHub App bot.
            </DialogDescription>
          </DialogHeader>

          {open ? (
            <IssueFormFields
              idPrefix="issue"
              projectId={projectId}
              title={title}
              body={body}
              labels={labels}
              assignees={assignees}
              titlePlaceholder="Short summary"
              bodyPlaceholder="Optional Markdown body"
              titleRequired
              titleAutoFocus
              disabled={saving}
              onTitleChange={setTitle}
              onBodyChange={setBody}
              onLabelsChange={setLabels}
              onAssigneesChange={setAssignees}
            />
          ) : null}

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
