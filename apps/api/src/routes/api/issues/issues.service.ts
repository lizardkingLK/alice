import {
  UserRoleEnum,
  type CreateIssueBody,
  type IssueAssignee,
  type IssueDetailRow,
  type ListIssuesQuery,
  type SyncProjectIssuesResult,
  type UpdateIssueBody,
} from '@repo/types';
import { requireUserWithRole } from '../../../lib/auth-helpers';
import type { GithubService } from '../github/github.service';
import {
  IssueAccessError,
  IssueGithubNotConfiguredError,
  IssueGithubUpstreamError,
  IssueNotFoundError,
} from './issues.errors';
import {
  mapGithubIssueHttpStatus,
  mapGithubIssueUpstreamError,
} from './issues.github-errors';
import type {
  GithubIssueUpsertInput,
  IssuesRepository,
  ListIssuesPaginatedResult,
  ProjectGithubBinding,
} from './issues.repository';

const GITHUB_API_URL = 'https://api.github.com';
const GITHUB_API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Alice-App',
  'X-GitHub-Api-Version': '2022-11-28',
} as const;

type GithubApiIssue = {
  id?: number;
  number?: number;
  title?: string;
  body?: string | null;
  state?: string;
  state_reason?: string | null;
  html_url?: string;
  user?: { login?: string } | null;
  labels?: Array<{
    name?: string;
    color?: string;
    description?: string | null;
  }>;
  assignees?: Array<{ login?: string; avatar_url?: string }>;
  created_at?: string;
  updated_at?: string;
  pull_request?: unknown;
};

function parseTimestamp(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function mapApiIssueToUpsertInput(
  projectId: string,
  repoOwner: string,
  repoName: string,
  issue: GithubApiIssue
): GithubIssueUpsertInput | null {
  if (
    issue.pull_request != null ||
    typeof issue.number !== 'number' ||
    !issue.title ||
    !issue.html_url ||
    (issue.state !== 'open' && issue.state !== 'closed')
  ) {
    return null;
  }

  return {
    projectId,
    repoOwner,
    repoName,
    issueNumber: issue.number,
    externalId: issue.id == null ? null : String(issue.id),
    title: issue.title,
    body: issue.body ?? null,
    state: issue.state,
    stateReason: issue.state_reason ?? null,
    labels: (issue.labels ?? []).flatMap((label) => {
      if (!label.name) {
        return [];
      }
      return [
        {
          name: label.name,
          color: label.color,
          description: label.description ?? undefined,
        },
      ];
    }),
    assignees: (issue.assignees ?? []).flatMap((assignee) => {
      if (!assignee.login) {
        return [];
      }
      return [
        {
          login: assignee.login,
          avatarUrl: assignee.avatar_url,
        },
      ];
    }),
    authorLogin: issue.user?.login ?? null,
    htmlUrl: issue.html_url,
    githubCreatedAt: parseTimestamp(issue.created_at),
    githubUpdatedAt: parseTimestamp(issue.updated_at),
  };
}

type SyncCounters = {
  fetched: number;
  upserted: number;
  skippedStale: number;
  skippedPullRequests: number;
};

type GithubGetErrorHandler = (status: number, errorText: string) => never;

async function fetchGithubJson<T>(
  accessToken: string,
  path: string,
  onError: GithubGetErrorHandler
): Promise<T> {
  const response = await fetch(`${GITHUB_API_URL}${path}`, {
    headers: {
      ...GITHUB_API_HEADERS,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    onError(response.status, await response.text());
  }

  return (await response.json()) as T;
}

async function fetchGithubRepoArrayPage<T>(
  accessToken: string,
  repoOwner: string,
  repoName: string,
  resource: string,
  page: number,
  onError: GithubGetErrorHandler,
  extraQuery = ''
): Promise<T[]> {
  const query = extraQuery
    ? `${extraQuery}&per_page=100&page=${page}`
    : `per_page=100&page=${page}`;
  const batch = await fetchGithubJson<T[]>(
    accessToken,
    `/repos/${repoOwner}/${repoName}/${resource}?${query}`,
    onError
  );
  return Array.isArray(batch) ? batch : [];
}

function throwGithubIssuesListingError(
  status: number,
  errorText: string
): never {
  throw new Error(`GitHub issues listing failed (${status}): ${errorText}`);
}

async function fetchGithubIssuesPage(
  accessToken: string,
  repoOwner: string,
  repoName: string,
  page: number
): Promise<GithubApiIssue[]> {
  return fetchGithubRepoArrayPage<GithubApiIssue>(
    accessToken,
    repoOwner,
    repoName,
    'issues',
    page,
    throwGithubIssuesListingError,
    'state=all'
  );
}

type GithubApiAssignee = {
  login?: string;
  avatar_url?: string;
};

function throwGithubAssigneesListingError(
  status: number,
  errorText: string
): never {
  throw new IssueGithubUpstreamError(
    mapGithubIssueUpstreamError('list-assignees', status, errorText),
    mapGithubIssueHttpStatus(status)
  );
}

async function fetchGithubAssigneesPage(
  accessToken: string,
  repoOwner: string,
  repoName: string,
  page: number
): Promise<GithubApiAssignee[]> {
  return fetchGithubRepoArrayPage<GithubApiAssignee>(
    accessToken,
    repoOwner,
    repoName,
    'assignees',
    page,
    throwGithubAssigneesListingError
  );
}

async function githubIssueWrite(
  accessToken: string,
  method: 'POST' | 'PATCH',
  path: string,
  body: Record<string, unknown>
): Promise<GithubApiIssue> {
  const response = await fetch(`${GITHUB_API_URL}${path}`, {
    method,
    headers: {
      ...GITHUB_API_HEADERS,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    const action = method === 'POST' ? 'create' : 'update';
    throw new IssueGithubUpstreamError(
      mapGithubIssueUpstreamError(action, response.status, errorText),
      mapGithubIssueHttpStatus(response.status)
    );
  }

  return (await response.json()) as GithubApiIssue;
}

export class IssuesService {
  constructor(
    private readonly issuesRepository: IssuesRepository,
    private readonly githubService: Pick<GithubService, 'getValidAccessToken'>
  ) {}

  async listIssuesPaginated(
    actorId: string,
    query: ListIssuesQuery
  ): Promise<ListIssuesPaginatedResult> {
    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);

    if (query.projectId && !accessibleProjectIds.includes(query.projectId)) {
      throw new IssueAccessError();
    }

    return this.issuesRepository.listIssuesPaginated(
      accessibleProjectIds,
      query
    );
  }

  async getIssueById(
    actorId: string,
    issueId: string
  ): Promise<IssueDetailRow> {
    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);
    const issue = await this.issuesRepository.findIssueById(
      issueId,
      accessibleProjectIds
    );

    if (!issue) {
      throw new IssueNotFoundError();
    }

    return issue;
  }

  private async requireManagerWithBinding(
    actorId: string,
    projectId: string
  ): Promise<{
    binding: ProjectGithubBinding;
    accessToken: string;
  }> {
    await requireUserWithRole(
      actorId,
      [UserRoleEnum.admin, UserRoleEnum.manager],
      'Only managers and administrators can write GitHub issues.'
    );

    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);
    if (!accessibleProjectIds.includes(projectId)) {
      throw new IssueAccessError();
    }

    const binding =
      await this.issuesRepository.findProjectGithubBinding(projectId);
    if (!binding) {
      throw new IssueGithubNotConfiguredError();
    }

    const accessToken = await this.githubService.getValidAccessToken(
      binding.connectionId
    );
    return { binding, accessToken };
  }

  private async persistGithubIssueResponse(
    binding: ProjectGithubBinding,
    issue: GithubApiIssue
  ): Promise<IssueDetailRow> {
    const mapped = mapApiIssueToUpsertInput(
      binding.projectId,
      binding.repoOwner,
      binding.repoName,
      issue
    );
    if (!mapped) {
      throw new IssueGithubUpstreamError(
        'GitHub returned an issue payload Alice could not persist.'
      );
    }

    const upserted = await this.issuesRepository.upsertFromGithub(mapped);
    const accessible = [binding.projectId];
    const detail = await this.issuesRepository.findIssueById(
      upserted.id,
      accessible
    );
    if (!detail) {
      throw new IssueNotFoundError(
        'Issue was written but could not be reloaded.'
      );
    }
    return detail;
  }

  /**
   * Create a GitHub issue on the project-bound repo, then upsert locally.
   */
  async createIssue(
    actorId: string,
    body: CreateIssueBody
  ): Promise<IssueDetailRow> {
    const { binding, accessToken } = await this.requireManagerWithBinding(
      actorId,
      body.projectId
    );

    const githubBody: Record<string, unknown> = {
      title: body.title,
    };
    if (body.body !== undefined) {
      githubBody.body = body.body;
    }
    if (body.labels) {
      githubBody.labels = body.labels;
    }
    if (body.assignees) {
      githubBody.assignees = body.assignees;
    }

    const created = await githubIssueWrite(
      accessToken,
      'POST',
      `/repos/${binding.repoOwner}/${binding.repoName}/issues`,
      githubBody
    );

    return this.persistGithubIssueResponse(binding, created);
  }

  /**
   * GitHub users who can be assigned on the project-bound repository.
   */
  async listAssignableUsers(
    actorId: string,
    projectId: string
  ): Promise<IssueAssignee[]> {
    const { binding, accessToken } = await this.requireManagerWithBinding(
      actorId,
      projectId
    );

    const users: IssueAssignee[] = [];
    const seen = new Set<string>();

    for (let page = 1; page <= 10; page += 1) {
      const batch = await fetchGithubAssigneesPage(
        accessToken,
        binding.repoOwner,
        binding.repoName,
        page
      );

      for (const user of batch) {
        const login = user.login?.trim();
        if (!login || seen.has(login.toLowerCase())) {
          continue;
        }
        seen.add(login.toLowerCase());
        users.push({
          login,
          avatarUrl: user.avatar_url,
        });
      }

      if (batch.length < 100) {
        break;
      }
    }

    users.sort((left, right) =>
      left.login.localeCompare(right.login, undefined, { sensitivity: 'base' })
    );
    return users;
  }

  /**
   * Patch a synced issue on GitHub, then upsert the response locally.
   * On upstream failure, records sync_status=error without clobbering fields.
   */
  async updateIssue(
    actorId: string,
    issueId: string,
    body: UpdateIssueBody
  ): Promise<IssueDetailRow> {
    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);
    const existing = await this.issuesRepository.findIssueById(
      issueId,
      accessibleProjectIds
    );
    if (!existing) {
      throw new IssueNotFoundError();
    }

    const { binding, accessToken } = await this.requireManagerWithBinding(
      actorId,
      existing.project_id
    );

    const githubBody: Record<string, unknown> = {};
    if (body.title !== undefined) {
      githubBody.title = body.title;
    }
    if (body.body !== undefined) {
      githubBody.body = body.body;
    }
    if (body.state !== undefined) {
      githubBody.state = body.state;
    }
    if (body.stateReason !== undefined) {
      githubBody.state_reason = body.stateReason;
    }
    if (body.labels !== undefined) {
      githubBody.labels = body.labels;
    }
    if (body.assignees !== undefined) {
      githubBody.assignees = body.assignees;
    }

    try {
      const updated = await githubIssueWrite(
        accessToken,
        'PATCH',
        `/repos/${binding.repoOwner}/${binding.repoName}/issues/${existing.issue_number}`,
        githubBody
      );
      return this.persistGithubIssueResponse(binding, updated);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'GitHub issue update failed.';
      await this.issuesRepository.markSyncError(issueId, message);
      throw error;
    }
  }

  private async upsertGithubIssueBatch(
    binding: {
      projectId: string;
      repoOwner: string;
      repoName: string;
    },
    batch: GithubApiIssue[],
    counters: SyncCounters
  ): Promise<void> {
    const toUpsert: GithubIssueUpsertInput[] = [];

    for (const issue of batch) {
      counters.fetched += 1;
      if (issue.pull_request != null) {
        counters.skippedPullRequests += 1;
        continue;
      }

      const mapped = mapApiIssueToUpsertInput(
        binding.projectId,
        binding.repoOwner,
        binding.repoName,
        issue
      );
      if (mapped) {
        toUpsert.push(mapped);
      }
    }

    const results = await Promise.all(
      toUpsert.map((mapped) => this.issuesRepository.upsertFromGithub(mapped))
    );

    for (const result of results) {
      if (result.skippedStale) {
        counters.skippedStale += 1;
      } else {
        counters.upserted += 1;
      }
    }
  }

  /**
   * Backfill / resync GitHub issues for a project-bound repo into
   * `version_control_issues` (excludes PRs returned by GitHub's /issues API).
   */
  async syncProjectIssuesFromGithub(
    actorId: string,
    projectId: string
  ): Promise<SyncProjectIssuesResult> {
    await requireUserWithRole(
      actorId,
      [UserRoleEnum.admin, UserRoleEnum.manager],
      'Only managers and administrators can sync GitHub issues.'
    );

    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);
    if (!accessibleProjectIds.includes(projectId)) {
      throw new IssueAccessError();
    }

    const binding =
      await this.issuesRepository.findProjectGithubBinding(projectId);
    if (!binding) {
      throw new IssueGithubNotConfiguredError();
    }

    const accessToken = await this.githubService.getValidAccessToken(
      binding.connectionId
    );

    const counters: SyncCounters = {
      fetched: 0,
      upserted: 0,
      skippedStale: 0,
      skippedPullRequests: 0,
    };

    for (let page = 1; page <= 50; page += 1) {
      const batch = await fetchGithubIssuesPage(
        accessToken,
        binding.repoOwner,
        binding.repoName,
        page
      );
      if (batch.length === 0) {
        break;
      }

      await this.upsertGithubIssueBatch(binding, batch, counters);

      if (batch.length < 100) {
        break;
      }
    }

    return {
      projectId: binding.projectId,
      repo: binding.repo,
      ...counters,
    };
  }
}
