import { describe, expect, it } from 'vitest';
import {
  buildGithubRepositoryUrl,
  buildJiraProjectUrl,
  getValidFigmaProjectUrl,
} from '@/app/projects/_helpers/project-integration-links';

describe('project integration URL builders', () => {
  describe('buildGithubRepositoryUrl', () => {
    it.each([
      ['alice/example-repository', 'alice/example-repository'],
      ['vercel/next.js', 'vercel/next.js'],
      ['open-source/repo_name', 'open-source/repo_name'],
      ['community/.github', 'community/.github'],
      ['team-2/repository-2026', 'team-2/repository-2026'],
    ])('builds a fixed-origin URL for %s', (slug, expectedPath) => {
      expect(buildGithubRepositoryUrl(slug)).toBe(
        `https://github.com/${expectedPath}`
      );
    });

    it.each([
      null,
      undefined,
      '',
      'alice',
      '/repository',
      'alice/',
      'alice/repository/extra',
      'alice//repository',
      '../repository',
      'alice/..',
      'alice/%2e%2e',
      'alice%2frepository',
      'alice\\repository',
      'alice/repository?tab=readme',
      'alice/repository#readme',
      'alice/repository.git',
      'https://github.com/alice/repository',
      'https://example.com/alice/repository',
      'git@github.com:alice/repository.git',
      'alice--team/repository',
      'alice/repo name',
      'alice/repository<script>',
    ])('rejects an invalid or unsafe repository identifier: %s', (slug) => {
      expect(buildGithubRepositoryUrl(slug)).toBeNull();
    });
  });

  describe('buildJiraProjectUrl', () => {
    it.each([
      ['ALICE', 'ALICE'],
      ['A1', 'A1'],
      ['ALICE2026', 'ALICE2026'],
      [`A${'X'.repeat(254)}`, `A${'X'.repeat(254)}`],
    ])(
      'builds the Jira Cloud project browse URL for %s',
      (key, expectedKey) => {
        expect(buildJiraProjectUrl('https://example.atlassian.net', key)).toBe(
          `https://example.atlassian.net/browse/${expectedKey}`
        );
      }
    );

    it('normalizes a safe trailing slash on the site origin', () => {
      expect(
        buildJiraProjectUrl('https://example.atlassian.net/', 'JIRA2026')
      ).toBe('https://example.atlassian.net/browse/JIRA2026');
    });

    it('supports a configured Jira Cloud project key longer than the default limit', () => {
      const projectKey = `ALICE${'X'.repeat(20)}`;

      expect(
        buildJiraProjectUrl('https://example.atlassian.net', projectKey)
      ).toBe(`https://example.atlassian.net/browse/${projectKey}`);
    });

    it.each([
      [null, 'ALICE'],
      [undefined, 'ALICE'],
      ['', 'ALICE'],
      ['https://example.atlassian.net', null],
      ['https://example.atlassian.net', undefined],
      ['https://example.atlassian.net', ''],
    ])(
      'returns null when a required value is missing',
      (siteUrl, projectKey) => {
        expect(buildJiraProjectUrl(siteUrl, projectKey)).toBeNull();
      }
    );

    it.each([
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- verifies HTTPS is required
      'http://example.atlassian.net',
      'javascript:alert(1)',
      'data:text/html,unsafe',
      '/relative',
      'not a URL',
      'https://user:password@example.atlassian.net',
      'https://example.atlassian.net:8443',
      'https://example.atlassian.net/jira',
      'https://example.atlassian.net?redirect=unsafe',
      'https://example.atlassian.net#fragment',
      'https://example.com',
      'https://example.atlassian.net.example.com',
    ])('rejects an invalid or unsafe Jira site URL: %s', (siteUrl) => {
      expect(buildJiraProjectUrl(siteUrl, 'ALICE')).toBeNull();
    });

    it.each([
      'A',
      'alice',
      '1ALICE',
      'JIRA_ALPHA',
      'ALICE-1',
      'ALICE/BOARD',
      'ALICE%2FBOARD',
      'ALICE..',
      'ALICE?',
      'ALICE#',
      'ALICE PROJECT',
      `A${'X'.repeat(255)}`,
    ])('rejects an invalid or unsafe Jira project key: %s', (projectKey) => {
      expect(
        buildJiraProjectUrl('https://example.atlassian.net', projectKey)
      ).toBeNull();
    });
  });

  describe('getValidFigmaProjectUrl', () => {
    it.each([
      'https://www.figma.com/design/file-1/Alice',
      'https://figma.com/proto/file-2/Alice',
      'https://www.figma.com/board/file-3/Alice',
    ])('returns a valid saved Figma resource URL: %s', (figmaUrl) => {
      expect(getValidFigmaProjectUrl(figmaUrl)).toBe(figmaUrl);
    });

    it('preserves valid resource query parameters', () => {
      const figmaUrl =
        'https://www.figma.com/design/file-1/Alice?node-id=1-2&t=abc123';

      expect(getValidFigmaProjectUrl(figmaUrl)).toBe(figmaUrl);
    });

    it.each([
      null,
      undefined,
      '',
      'not a URL',
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- verifies HTTPS is required
      'http://www.figma.com/design/file-1/Alice',
      'javascript:alert(1)',
      'https://example.com/design/file-1/Alice',
      'https://www.figma.com/',
      'https://user:password@www.figma.com/design/file-1/Alice',
      'https://www.figma.com:8443/design/file-1/Alice',
    ])('rejects an invalid or unsafe Figma URL: %s', (figmaUrl) => {
      expect(getValidFigmaProjectUrl(figmaUrl)).toBeNull();
    });
  });
});
