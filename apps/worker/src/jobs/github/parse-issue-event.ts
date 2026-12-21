import type {
  GithubSyncIssuePayload,
  GithubWebhookIngestPayload,
} from '@repo/jobs';
import { asNonEmptyString, asPositiveInt } from './parse-helpers';

type GithubIssueLabel = {
  name?: unknown;
  color?: unknown;
  description?: unknown;
};

type GithubIssueUser = {
  login?: unknown;
  avatar_url?: unknown;
};

type GithubIssueBody = {
  action?: unknown;
  issue?: {
    id?: unknown;
    number?: unknown;
    title?: unknown;
    body?: unknown;
    state?: unknown;
    state_reason?: unknown;
    html_url?: unknown;
    user?: GithubIssueUser;
    labels?: unknown;
    assignees?: unknown;
    created_at?: unknown;
    updated_at?: unknown;
    pull_request?: unknown;
  };
  repository?: {
    name?: unknown;
    owner?: { login?: unknown };
  };
  installation?: { id?: unknown };
};

function mapLabels(labels: unknown): GithubSyncIssuePayload['labels'] {
  if (!Array.isArray(labels)) {
    return [];
  }
  return labels.flatMap((label) => {
    if (!label || typeof label !== 'object') {
      return [];
    }
    const row = label as GithubIssueLabel;
    const name = asNonEmptyString(row.name);
    if (!name) {
      return [];
    }
    return [
      {
        name,
        color: asNonEmptyString(row.color) ?? undefined,
        description: asNonEmptyString(row.description) ?? undefined,
      },
    ];
  });
}

function mapAssignees(assignees: unknown): GithubSyncIssuePayload['assignees'] {
  if (!Array.isArray(assignees)) {
    return [];
  }
  return assignees.flatMap((assignee) => {
    if (!assignee || typeof assignee !== 'object') {
      return [];
    }
    const row = assignee as GithubIssueUser;
    const login = asNonEmptyString(row.login);
    if (!login) {
      return [];
    }
    return [
      {
        login,
        avatarUrl: asNonEmptyString(row.avatar_url) ?? undefined,
      },
    ];
  });
}

function mapState(state: unknown): 'open' | 'closed' | null {
  if (state === 'open' || state === 'closed') {
    return state;
  }
  return null;
}

/**
 * Normalize a GitHub `issues` webhook into a sync job payload.
 * Skips pull-request masquerading as issues and incomplete payloads.
 */
export function parseIssueSyncPayload(
  ingest: GithubWebhookIngestPayload
): GithubSyncIssuePayload | null {
  const body = (ingest.payload ?? {}) as GithubIssueBody;
  const issue = body.issue;
  if (!issue) {
    return null;
  }

  // GitHub may include PRs in some issue-shaped payloads — never sync those here.
  if (issue.pull_request != null) {
    return null;
  }

  const installationId =
    ingest.installationId ?? asPositiveInt(body.installation?.id);
  const repoOwner = asNonEmptyString(body.repository?.owner?.login);
  const repoName = asNonEmptyString(body.repository?.name);
  const issueNumber = asPositiveInt(issue.number);
  const title = asNonEmptyString(issue.title);
  const htmlUrl = asNonEmptyString(issue.html_url);
  const state = mapState(issue.state);
  const action = asNonEmptyString(body.action) ?? ingest.action ?? 'unknown';

  if (
    installationId == null ||
    !repoOwner ||
    !repoName ||
    issueNumber == null ||
    !title ||
    !htmlUrl ||
    !state
  ) {
    return null;
  }

  const parsedExternalId = asPositiveInt(issue.id);
  const externalId = parsedExternalId == null ? null : String(parsedExternalId);

  return {
    deliveryId: ingest.deliveryId,
    installationId,
    action,
    repoOwner,
    repoName,
    issueNumber,
    externalId,
    title,
    body: asNonEmptyString(issue.body),
    state,
    stateReason: asNonEmptyString(issue.state_reason),
    labels: mapLabels(issue.labels),
    assignees: mapAssignees(issue.assignees),
    authorLogin: asNonEmptyString(issue.user?.login),
    htmlUrl,
    githubCreatedAt: asNonEmptyString(issue.created_at),
    githubUpdatedAt: asNonEmptyString(issue.updated_at),
    receivedAt: ingest.receivedAt,
  };
}
