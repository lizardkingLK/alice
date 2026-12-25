export type GithubIssueAction = 'create' | 'update' | 'list-assignees';

type GithubErrorItem = {
  field?: string;
  code?: string;
  message?: string;
};

type GithubErrorBody = {
  message?: string;
  errors?: GithubErrorItem[];
};

const ACTION_FALLBACK: Record<GithubIssueAction, string> = {
  create: 'Could not create the GitHub issue. Try again.',
  update: 'Could not update the GitHub issue. Try again.',
  'list-assignees': 'Could not load GitHub assignees for this repository.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseGithubErrorBody(errorText: string): GithubErrorBody | null {
  const trimmed = errorText.trim();
  if (!trimmed.startsWith('{')) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isRecord(parsed)) {
      return null;
    }

    const errors = Array.isArray(parsed.errors)
      ? parsed.errors.filter(isRecord).map((item) => ({
          field: typeof item.field === 'string' ? item.field : undefined,
          code: typeof item.code === 'string' ? item.code : undefined,
          message: typeof item.message === 'string' ? item.message : undefined,
        }))
      : undefined;

    return {
      message: typeof parsed.message === 'string' ? parsed.message : undefined,
      errors,
    };
  } catch {
    return null;
  }
}

function fieldValidationMessage(field: string | undefined): string | null {
  if (field === 'assignees') {
    return 'One or more assignees are not valid GitHub users for this repository. Choose people from the assignee list.';
  }
  if (field === 'labels') {
    return 'GitHub rejected one or more labels. Check the label names and try again.';
  }
  if (field === 'title') {
    return 'GitHub rejected the issue title. Use a shorter or different title.';
  }
  if (field === 'body') {
    return 'GitHub rejected the issue description.';
  }
  return null;
}

function validationFailedMessage(body: GithubErrorBody | null): string {
  const fields = body?.errors ?? [];
  for (const item of fields) {
    const mapped = fieldValidationMessage(item.field);
    if (mapped) {
      return mapped;
    }
  }

  return 'GitHub rejected the issue details. Check the title, labels, and assignees.';
}

function statusMessage(
  action: GithubIssueAction,
  status: number,
  body: GithubErrorBody | null
): string | null {
  if (status === 401) {
    return 'GitHub App authentication failed. Reconnect the project GitHub App and try again.';
  }
  if (status === 403) {
    return 'GitHub denied this request. Check that the App has Issues write access on the bound repository.';
  }
  if (status === 404) {
    if (action === 'list-assignees') {
      return 'GitHub could not find this repository, so assignees could not be loaded.';
    }
    return 'GitHub could not find this repository or issue.';
  }
  if (status === 410) {
    return 'GitHub issues are disabled for this repository.';
  }
  if (status === 422) {
    return validationFailedMessage(body);
  }
  if (status === 429) {
    return 'GitHub rate limit reached. Try again in a few minutes.';
  }
  if (status >= 500) {
    return 'GitHub is unavailable. Try again shortly.';
  }
  return null;
}

/**
 * Map a GitHub Issues API failure to a user-facing message without echoing
 * raw GitHub JSON.
 */
export function mapGithubIssueUpstreamError(
  action: GithubIssueAction,
  status: number,
  errorText: string
): string {
  const body = parseGithubErrorBody(errorText);
  return statusMessage(action, status, body) ?? ACTION_FALLBACK[action];
}

export function mapGithubIssueHttpStatus(status: number): number {
  if (status >= 400 && status < 600) {
    return status;
  }
  return 502;
}
