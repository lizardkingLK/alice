const ASSIGNEE_VALIDATION_MESSAGE =
  'One or more assignees are not valid GitHub users for this repository. Choose people from the assignee list.';

const GENERIC_GITHUB_WRITE_MESSAGE =
  'Could not save the GitHub issue. Check the title, labels, and assignees.';

type GithubErrorItem = {
  field?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extractGithubJson(message: string): Record<string, unknown> | null {
  const jsonStart = message.indexOf('{');
  if (jsonStart < 0 || !message.includes('documentation_url')) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(message.slice(jsonStart));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function githubJsonHasAssigneeError(body: Record<string, unknown>): boolean {
  if (!Array.isArray(body.errors)) {
    return false;
  }

  return body.errors.some((item) => {
    if (!isRecord(item)) {
      return false;
    }
    const error = item as GithubErrorItem;
    return error.field === 'assignees';
  });
}

/**
 * Prefer API messages, but never toast raw GitHub validation JSON if an older
 * API still forwards it.
 */
export function issueWriteErrorMessage(
  error: unknown,
  fallback: string
): string {
  const raw = error instanceof Error ? error.message.trim() : '';
  if (!raw) {
    return fallback;
  }

  const githubJson = extractGithubJson(raw);
  if (githubJson) {
    if (githubJsonHasAssigneeError(githubJson)) {
      return ASSIGNEE_VALIDATION_MESSAGE;
    }
    return GENERIC_GITHUB_WRITE_MESSAGE;
  }

  if (/^GitHub issue (create|update) failed/i.test(raw)) {
    return GENERIC_GITHUB_WRITE_MESSAGE;
  }

  return raw;
}
