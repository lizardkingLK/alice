import { isValidFigmaProjectUrl } from '@repo/types';
import { parseGithubRepoPath } from '@/lib/projects/github-repo-path';

const GITHUB_ORIGIN = 'https://github.com';
const ATLASSIAN_CLOUD_SITE_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.atlassian\.net$/;
const GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPOSITORY = /^[A-Za-z0-9._-]{1,100}$/;
const JIRA_PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,254}$/;

function getJiraCloudOrigin(siteUrl: string): string | null {
  try {
    const url = new URL(siteUrl);
    const hasUnexpectedComponents =
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      url.port !== '' ||
      (url.pathname !== '' && url.pathname !== '/') ||
      url.search !== '' ||
      url.hash !== '';

    if (
      hasUnexpectedComponents ||
      !ATLASSIAN_CLOUD_SITE_HOST.test(url.hostname)
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

/** Build a fixed-origin GitHub repository URL from the persisted `owner/repo` slug. */
export function buildGithubRepositoryUrl(
  repositorySlug: string | null | undefined
): string | null {
  const trimmed = repositorySlug?.trim();
  if (
    !trimmed ||
    trimmed.includes('%') ||
    trimmed.includes('\\') ||
    trimmed.split('/').length !== 2
  ) {
    return null;
  }

  const { owner, repoName } = parseGithubRepoPath(trimmed);
  const isValidOwner =
    GITHUB_OWNER.test(owner) && !owner.includes('--') && owner !== '.';
  const isValidRepository =
    GITHUB_REPOSITORY.test(repoName) && repoName !== '.' && repoName !== '..';

  if (
    !isValidOwner ||
    !isValidRepository ||
    trimmed !== `${owner}/${repoName}`
  ) {
    return null;
  }

  return `${GITHUB_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;
}

/** Build a Jira Cloud project route without requiring browser-side OAuth data. */
export function buildJiraProjectUrl(
  siteUrl: string | null | undefined,
  projectKey: string | null | undefined
): string | null {
  if (!siteUrl || !projectKey) {
    return null;
  }

  const origin = getJiraCloudOrigin(siteUrl);
  const trimmedProjectKey = projectKey.trim();
  if (!origin || !JIRA_PROJECT_KEY.test(trimmedProjectKey)) {
    return null;
  }

  return `${origin}/browse/${encodeURIComponent(trimmedProjectKey)}`;
}

/** Return the saved Figma resource URL unchanged after shared saved-link validation. */
export function getValidFigmaProjectUrl(
  figmaUrl: string | null | undefined
): string | null {
  const trimmed = figmaUrl?.trim();
  return trimmed && isValidFigmaProjectUrl(trimmed) ? trimmed : null;
}
