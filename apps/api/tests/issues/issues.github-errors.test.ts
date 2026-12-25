import { describe, expect, it } from 'vitest';
import { mapGithubIssueUpstreamError } from '../../src/routes/api/issues/issues.github-errors';

const ASSIGNEE_VALIDATION_JSON = JSON.stringify({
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
  status: '422',
});

describe('mapGithubIssueUpstreamError', () => {
  it('maps invalid assignees without echoing GitHub JSON', () => {
    const message = mapGithubIssueUpstreamError(
      'create',
      422,
      ASSIGNEE_VALIDATION_JSON
    );

    expect(message).toBe(
      'One or more assignees are not valid GitHub users for this repository. Choose people from the assignee list.'
    );
    expect(message).not.toContain('documentation_url');
    expect(message).not.toContain('Not assigned');
  });

  it('maps GitHub permission and rate-limit failures', () => {
    expect(mapGithubIssueUpstreamError('update', 403, 'forbidden')).toContain(
      'Issues write access'
    );
    expect(mapGithubIssueUpstreamError('create', 429, 'rate')).toContain(
      'rate limit'
    );
  });
});
