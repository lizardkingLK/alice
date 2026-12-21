import { z } from 'zod';

export const githubIssueStateSchema = z.enum(['open', 'closed']);

export const githubIssueLabelSchema = z.object({
  name: z.string().min(1),
  color: z.string().optional(),
  description: z.string().optional(),
});

export const githubIssueAssigneeSchema = z.object({
  login: z.string().min(1),
  avatarUrl: z.string().optional(),
});

/** Payload for `github.sync.issue` (webhook or backfill). */
export const githubSyncIssuePayloadSchema = z.object({
  deliveryId: z.string().min(1),
  installationId: z.number().int().positive(),
  action: z.string().min(1),
  repoOwner: z.string().min(1),
  repoName: z.string().min(1),
  issueNumber: z.number().int().positive(),
  externalId: z.string().nullable(),
  title: z.string().min(1),
  body: z.string().nullable(),
  state: githubIssueStateSchema,
  stateReason: z.string().nullable(),
  labels: z.array(githubIssueLabelSchema),
  assignees: z.array(githubIssueAssigneeSchema),
  authorLogin: z.string().nullable(),
  htmlUrl: z.string().min(1),
  githubCreatedAt: z.string().nullable(),
  githubUpdatedAt: z.string().nullable(),
  receivedAt: z.string().min(1),
});

export type GithubSyncIssuePayload = z.infer<
  typeof githubSyncIssuePayloadSchema
>;

export function githubSyncIssueJobId(deliveryId: string): string {
  return `github-sync-issue-${deliveryId}`;
}

/**
 * True when an incoming GitHub update is older than or equal to what we already
 * stored (out-of-order / delayed webhook + outbound-echo protection).
 * Equal timestamps are treated as echoes of our own write.
 */
export function isStaleGithubIssueUpdate(input: {
  existingUpdatedAt: Date | string | null | undefined;
  incomingUpdatedAt: Date | string | null | undefined;
}): boolean {
  if (!input.existingUpdatedAt || !input.incomingUpdatedAt) {
    return false;
  }
  const existingMs = new Date(input.existingUpdatedAt).getTime();
  const incomingMs = new Date(input.incomingUpdatedAt).getTime();
  if (Number.isNaN(existingMs) || Number.isNaN(incomingMs)) {
    return false;
  }
  return incomingMs <= existingMs;
}
