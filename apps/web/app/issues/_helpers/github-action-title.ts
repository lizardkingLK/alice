/**
 * Disabled-button tooltip when GitHub issue actions need a bound project.
 */
export function githubActionTitle(
  action: 'sync' | 'create',
  projectId: string | null | undefined,
  githubConfigured: boolean
): string {
  if (!projectId) {
    return action === 'sync'
      ? 'Select a project to sync'
      : 'Select a project to create an issue';
  }
  if (!githubConfigured) {
    return 'Bind GitHub on the project first';
  }
  return action === 'sync'
    ? 'Sync issues from GitHub'
    : 'Create a GitHub issue';
}
