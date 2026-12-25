import { z } from 'zod';
import type { version_control_issuesGetPayload } from '../../generated/prisma/models/version_control_issues.js';
import {
  emptyToUndefined,
  paginatedListLimitField,
  paginatedListPageField,
} from './query-preprocess.js';

export const ISSUE_STATES = ['open', 'closed'] as const;
export type IssueState = (typeof ISSUE_STATES)[number];

export const ISSUE_SYNC_STATUSES = ['synced', 'pending', 'error'] as const;
export type IssueSyncStatus = (typeof ISSUE_SYNC_STATUSES)[number];

export const issueLabelSchema = z.object({
  name: z.string().min(1),
  color: z.string().optional(),
  description: z.string().optional(),
});
export type IssueLabel = z.infer<typeof issueLabelSchema>;

export const issueAssigneeSchema = z.object({
  login: z.string().min(1),
  avatarUrl: z.string().optional(),
});
export type IssueAssignee = z.infer<typeof issueAssigneeSchema>;

/**
 * GitHub username: alphanumeric or single hyphens, cannot start/end with a
 * hyphen, max 39 characters. GitHub App bots may appear as `name[bot]`.
 */
export const GITHUB_LOGIN_PATTERN =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}(?:\[bot\])?$/;

export const githubLoginSchema = z
  .string()
  .trim()
  .min(1, { message: 'Each assignee must be a GitHub username.' })
  .regex(GITHUB_LOGIN_PATTERN, {
    message:
      'Assignees must be GitHub usernames. Choose people from the assignee list.',
  });

export const issueProjectSelect = {
  id: true,
  name: true,
  key: true,
} as const;

export const issueListSelect = {
  id: true,
  project_id: true,
  work_item_id: true,
  vendor: true,
  repo_owner: true,
  repo_name: true,
  issue_number: true,
  external_id: true,
  title: true,
  body: true,
  state: true,
  state_reason: true,
  labels: true,
  assignees: true,
  author_login: true,
  html_url: true,
  github_created_at: true,
  github_updated_at: true,
  last_synced_at: true,
  sync_status: true,
  sync_error: true,
  created_at: true,
  updated_at: true,
  project: { select: issueProjectSelect },
} as const;

export const issueDetailSelect = issueListSelect;

export type IssueListRow = version_control_issuesGetPayload<{
  select: typeof issueListSelect;
}>;

export type IssueDetailRow = version_control_issuesGetPayload<{
  select: typeof issueDetailSelect;
}>;

const optionalUuid = z.preprocess(emptyToUndefined, z.uuid().optional());
const optionalTrimmedString = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1).optional()
);

export const listIssuesQuerySchema = z
  .object({
    page: paginatedListPageField,
    limit: paginatedListLimitField(20, 100),
    projectId: optionalUuid,
    state: z.preprocess(emptyToUndefined, z.enum(ISSUE_STATES).optional()),
    search: optionalTrimmedString,
    label: optionalTrimmedString,
    assignee: optionalTrimmedString,
  })
  .transform((query) => ({
    page: query.page,
    limit: query.limit,
    projectId: query.projectId,
    state: query.state,
    search: query.search,
    label: query.label,
    assignee: query.assignee,
  }));

/**
 * Explicit optional filters — `z.infer` of the transform above would make
 * every filter key required as `T | undefined`, which forces call sites to
 * pass `undefined` for unused filters.
 */
export type ListIssuesQuery = {
  page: number;
  limit: number;
  projectId?: string;
  state?: IssueState;
  search?: string;
  label?: string;
  assignee?: string;
};

export const syncProjectIssuesBodySchema = z.object({
  projectId: z.uuid(),
});

export type SyncProjectIssuesBody = z.infer<typeof syncProjectIssuesBodySchema>;

export const syncProjectIssuesResultSchema = z.object({
  projectId: z.uuid(),
  repo: z.string().min(1),
  fetched: z.number().int().nonnegative(),
  upserted: z.number().int().nonnegative(),
  skippedStale: z.number().int().nonnegative(),
  skippedPullRequests: z.number().int().nonnegative(),
});

export type SyncProjectIssuesResult = z.infer<
  typeof syncProjectIssuesResultSchema
>;

export const listIssueAssigneesQuerySchema = z.object({
  projectId: z.uuid({ message: 'A project is required to load assignees.' }),
});

export type ListIssueAssigneesQuery = z.infer<
  typeof listIssueAssigneesQuerySchema
>;

export const createIssueBodySchema = z.object({
  projectId: z.uuid(),
  title: z
    .string()
    .trim()
    .min(1, { message: 'Title is required.' })
    .max(256, { message: 'Title must be 256 characters or fewer.' }),
  body: z.string().max(65_536).nullable().optional(),
  labels: z.array(z.string().trim().min(1)).max(20).optional(),
  assignees: z.array(githubLoginSchema).max(20).optional(),
});

export type CreateIssueBody = z.infer<typeof createIssueBodySchema>;

export const updateIssueBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { message: 'Title is required.' })
      .max(256, { message: 'Title must be 256 characters or fewer.' })
      .optional(),
    body: z.string().max(65_536).nullable().optional(),
    state: z.enum(ISSUE_STATES).optional(),
    stateReason: z.string().trim().min(1).max(64).nullable().optional(),
    labels: z.array(z.string().trim().min(1)).max(20).optional(),
    assignees: z.array(githubLoginSchema).max(20).optional(),
  })
  .refine(
    (body) =>
      body.title !== undefined ||
      body.body !== undefined ||
      body.state !== undefined ||
      body.stateReason !== undefined ||
      body.labels !== undefined ||
      body.assignees !== undefined,
    { message: 'At least one field is required' }
  );

export type UpdateIssueBody = z.infer<typeof updateIssueBodySchema>;
