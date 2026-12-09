import { describe, expect, it } from 'vitest';
import {
  buildAllProjectsWorkspaceBreadcrumbOverrides,
  buildProjectBreadcrumbOverrides,
  buildProjectDetailsTabBreadcrumbOverrides,
  buildProjectShareUrl,
  isAllProjectsPathSegment,
  isProjectUuid,
  isReservedProjectKey,
  looksLikeProjectKey,
  normalizeProjectKey,
  projectDetailHref,
  projectShareHref,
  withProjectSearchParams,
} from '@/app/projects/_helpers/project-links';

describe('project key share helpers', () => {
  it('detects project UUIDs', () => {
    expect(isProjectUuid('a1b2c3d4-e5f6-7890-abcd-ef1234567890')).toBe(true);
    expect(isProjectUuid('ABC')).toBe(false);
  });

  it('detects Jira-style project keys and reserves ALL', () => {
    expect(looksLikeProjectKey('ABC')).toBe(true);
    expect(looksLikeProjectKey('ab12')).toBe(true);
    expect(looksLikeProjectKey('A')).toBe(false);
    expect(looksLikeProjectKey('ALL')).toBe(false);
    expect(looksLikeProjectKey('all')).toBe(false);
    expect(isReservedProjectKey('all')).toBe(true);
    expect(isAllProjectsPathSegment('All')).toBe(true);
    expect(isAllProjectsPathSegment('*')).toBe(true);
    expect(looksLikeProjectKey('TOO-LONG-KEY')).toBe(false);
    expect(looksLikeProjectKey('a1b2c3d4-e5f6-7890-abcd-ef1234567890')).toBe(
      false
    );
  });

  it('normalizes and builds share hrefs', () => {
    expect(normalizeProjectKey(' abc ')).toBe('ABC');
    expect(projectShareHref('abc')).toBe('/projects/ABC');
    expect(buildProjectShareUrl('https://app.example.com/', 'abc')).toBe(
      'https://app.example.com/projects/ABC'
    );
  });

  it('builds canonical detail hrefs with path-parameterized tabs', () => {
    expect(projectDetailHref('abc')).toBe('/projects/ABC');
    expect(projectDetailHref('ABC', 'members')).toBe(
      '/projects/ABC/details/members'
    );
    expect(projectDetailHref('ABC', 'work-items')).toBe(
      '/projects/ABC/details/work-items'
    );
    expect(projectDetailHref('ABC', 'sprints')).toBe(
      '/projects/ABC/details/sprints'
    );
    expect(projectDetailHref('ABC', 'details')).toBe('/projects/ABC');
  });

  it('passes UUID detail hrefs through for redirect resolution', () => {
    const uuid = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
    expect(projectDetailHref(uuid)).toBe(`/projects/${uuid}`);
    expect(projectDetailHref(uuid, 'teams')).toBe(
      `/projects/${uuid}/details/teams`
    );
  });

  it('builds breadcrumbs with the canonical project path and details tabs', () => {
    expect(buildProjectBreadcrumbOverrides('abc', 'Alpha')).toEqual([
      { label: 'Dashboard', url: '/dashboard' },
      { label: 'Projects', url: '/projects' },
      { label: 'Alpha', url: '/projects/ABC' },
    ]);

    expect(
      buildProjectDetailsTabBreadcrumbOverrides('abc', 'Alpha', 'work-items')
    ).toEqual([
      { label: 'Dashboard', url: '/dashboard' },
      { label: 'Projects', url: '/projects' },
      { label: 'Alpha', url: '/projects/ABC' },
      { label: 'Details', url: '/projects/ABC' },
      { label: 'Work Items', url: '/projects/ABC/details/work-items' },
    ]);

    expect(
      buildAllProjectsWorkspaceBreadcrumbOverrides(
        'Board',
        '/projects/all/board'
      )
    ).toEqual([
      { label: 'Dashboard', url: '/dashboard' },
      { label: 'Projects', url: '/projects' },
      {
        label: '*',
        url: '/projects',
        title: 'All projects',
        emphasis: 'bold',
      },
      { label: 'Board', url: '/projects/all/board' },
    ]);
  });

  it('preserves search params when redirecting between project path forms', () => {
    expect(withProjectSearchParams('/projects/ABC', { tab: 'members' })).toBe(
      '/projects/ABC?tab=members'
    );
    expect(withProjectSearchParams('/projects/ABC', {})).toBe('/projects/ABC');
  });

  it('merges into an href that already has a query string', () => {
    expect(
      withProjectSearchParams('/projects/ABC?tab=work-items', {
        tab: 'work-items',
        search: 'bug',
      })
    ).toBe('/projects/ABC?tab=work-items&search=bug');
    expect(
      withProjectSearchParams('/projects/ABC?tab=sprints', {
        tab: 'sprints',
      })
    ).toBe('/projects/ABC?tab=sprints');
  });
});
