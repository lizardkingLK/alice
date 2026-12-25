'use client';

import { Input } from '@repo/ui/components/ui/input';
import { Label } from '@repo/ui/components/ui/label';
import { Textarea } from '@repo/ui/components/ui/textarea';
import { IssueAssigneePicker } from '@/app/issues/_components/issue-assignee-picker';
import type { IssueAssignee } from '@/app/issues/_types/issues.types';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueFormFieldsProps = {
  readonly idPrefix: string;
  readonly projectId: string;
  readonly title: string;
  readonly body: string;
  readonly labels: string;
  readonly assignees: readonly string[];
  readonly knownAssignees?: readonly IssueAssignee[];
  readonly bodyRows?: number;
  readonly titlePlaceholder?: string;
  readonly bodyPlaceholder?: string;
  readonly titleRequired?: boolean;
  readonly titleAutoFocus?: boolean;
  readonly disabled?: boolean;
  readonly onTitleChange: (value: string) => void;
  readonly onBodyChange: (value: string) => void;
  readonly onLabelsChange: (value: string) => void;
  readonly onAssigneesChange: (logins: string[]) => void;
};
/* eslint-enable no-unused-vars */

export function IssueFormFields({
  idPrefix,
  projectId,
  title,
  body,
  labels,
  assignees,
  knownAssignees,
  bodyRows = 6,
  titlePlaceholder,
  bodyPlaceholder,
  titleRequired = false,
  titleAutoFocus = false,
  disabled = false,
  onTitleChange,
  onBodyChange,
  onLabelsChange,
  onAssigneesChange,
}: Readonly<IssueFormFieldsProps>) {
  const titleId = `${idPrefix}-title`;
  const bodyId = `${idPrefix}-body`;
  const labelsId = `${idPrefix}-labels`;
  const assigneesId = `${idPrefix}-assignees`;

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor={titleId}>Title</Label>
        <Input
          id={titleId}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder={titlePlaceholder}
          required={titleRequired}
          maxLength={256}
          autoFocus={titleAutoFocus}
          disabled={disabled}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={bodyId}>Description</Label>
        <Textarea
          id={bodyId}
          value={body}
          onChange={(event) => onBodyChange(event.target.value)}
          placeholder={bodyPlaceholder}
          rows={bodyRows}
          disabled={disabled}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={labelsId}>Labels</Label>
        <Input
          id={labelsId}
          value={labels}
          onChange={(event) => onLabelsChange(event.target.value)}
          placeholder="bug, triage"
          disabled={disabled}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={assigneesId}>Assignees</Label>
        <IssueAssigneePicker
          id={assigneesId}
          projectId={projectId}
          value={assignees}
          knownAssignees={knownAssignees}
          disabled={disabled}
          onChange={onAssigneesChange}
        />
      </div>
    </div>
  );
}
