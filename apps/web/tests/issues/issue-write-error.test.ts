import { describe, expect, it } from 'vitest';
import { issueWriteErrorMessage } from '@/app/issues/_helpers/issue-write-error';

describe('issueWriteErrorMessage', () => {
  it('maps leaked GitHub assignee validation JSON to a readable toast', () => {
    const error = new Error(
      `GitHub issue create failed (422): ${JSON.stringify({
        message: 'Validation Failed',
        errors: [
          {
            value: 'Not assigned',
            resource: 'Issue',
            field: 'assignees',
            code: 'invalid',
          },
        ],
        documentation_url:
          'https://docs.github.com/rest/issues/issues#create-an-issue',
      })}`
    );

    expect(issueWriteErrorMessage(error, 'Failed to create issue.')).toBe(
      'One or more assignees are not valid GitHub users for this repository. Choose people from the assignee list.'
    );
  });

  it('keeps already-friendly API messages', () => {
    expect(
      issueWriteErrorMessage(
        new Error('Title is required.'),
        'Failed to create issue.'
      )
    ).toBe('Title is required.');
  });
});
