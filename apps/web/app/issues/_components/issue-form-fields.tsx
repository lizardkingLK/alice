'use client';

import { Input } from '@repo/ui/components/ui/input';
import { Label } from '@repo/ui/components/ui/label';
import { Textarea } from '@repo/ui/components/ui/textarea';

/* eslint-disable no-unused-vars -- callback prop types */
type IssueFormFieldsProps = {
  readonly idPrefix: string;
  readonly title: string;
  readonly body: string;
  readonly labels: string;
  readonly assignees: string;
  readonly bodyRows?: number;
  readonly titlePlaceholder?: string;
  readonly bodyPlaceholder?: string;
  readonly titleRequired?: boolean;
  readonly titleAutoFocus?: boolean;
  readonly onTitleChange: (value: string) => void;
  readonly onBodyChange: (value: string) => void;
  readonly onLabelsChange: (value: string) => void;
  readonly onAssigneesChange: (value: string) => void;
};
/* eslint-enable no-unused-vars */

export function IssueFormFields({
  idPrefix,
  title,
  body,
  labels,
  assignees,
  bodyRows = 6,
  titlePlaceholder,
  bodyPlaceholder,
  titleRequired = false,
  titleAutoFocus = false,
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
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        <div className="grid gap-2">
          <Label htmlFor={labelsId}>Labels</Label>
          <Input
            id={labelsId}
            value={labels}
            onChange={(event) => onLabelsChange(event.target.value)}
            placeholder="bug, triage"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={assigneesId}>Assignees</Label>
          <Input
            id={assigneesId}
            value={assignees}
            onChange={(event) => onAssigneesChange(event.target.value)}
            placeholder="octocat"
          />
        </div>
      </div>
    </div>
  );
}
