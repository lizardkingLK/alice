import {
  githubSyncIssuePayloadSchema,
  type GithubSyncIssuePayload,
} from '@repo/jobs';
import { findProjectsBoundToGithubRepo } from './github/find-bound-projects';
import { upsertSyncedIssue } from './github/upsert-issue';

/**
 * Sync a GitHub issue into `version_control_issues` for every Alice project
 * bound to the installation + owner/repo.
 */
export async function handleGithubSyncIssue(
  data: GithubSyncIssuePayload
): Promise<void> {
  const payload = githubSyncIssuePayloadSchema.parse(data);

  const projects = await findProjectsBoundToGithubRepo({
    installationId: payload.installationId,
    repoOwner: payload.repoOwner,
    repoName: payload.repoName,
  });

  if (projects.length === 0) {
    console.log(
      JSON.stringify({
        msg: 'github.sync.issue.skip',
        reason: 'no_bound_project',
        deliveryId: payload.deliveryId,
        installationId: payload.installationId,
        repo: `${payload.repoOwner}/${payload.repoName}`,
      })
    );
    return;
  }

  const results = await Promise.all(
    projects.map(async (project) => {
      const [owner, name] = project.repo.split('/');
      const result = await upsertSyncedIssue({
        projectId: project.id,
        payload,
        repoOwner: owner ?? payload.repoOwner,
        repoName: name ?? payload.repoName,
      });
      return { projectKey: project.key, result };
    })
  );

  console.log(
    JSON.stringify({
      msg: 'github.sync.issue.applied',
      deliveryId: payload.deliveryId,
      action: payload.action,
      issueNumber: payload.issueNumber,
      projects: results.map(({ projectKey, result }) => ({
        projectKey,
        created: result.created,
        skippedStale: result.skippedStale,
        deleted: result.deleted,
        id: result.id || null,
      })),
    })
  );
}
