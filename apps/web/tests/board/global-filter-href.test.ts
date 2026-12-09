import { describe, expect, it } from 'vitest';
import {
  buildGlobalFilterHref,
  projectKeyForId,
  sprintSlugForId,
} from '@/app/board/_helpers/global-filter-href';

describe('buildGlobalFilterHref', () => {
  it('builds project-rooted board paths with sprint filter in query', () => {
    expect(buildGlobalFilterHref({ area: 'board' })).toBe(
      '/projects/all/board'
    );
    expect(buildGlobalFilterHref({ area: 'board', projectKey: 'SCRUM' })).toBe(
      '/projects/SCRUM/board'
    );
    expect(
      buildGlobalFilterHref({
        area: 'board',
        projectKey: 'SCRUM',
        sprintSlug: 'sprint-1',
      })
    ).toBe('/projects/SCRUM/board?sprint=sprint-1');
  });

  it('keeps non-entity query params', () => {
    const params = new URLSearchParams('tab=calendar&labels=bug');
    params.set('project', 'uuid-should-strip');
    expect(
      buildGlobalFilterHref({
        area: 'board',
        projectKey: 'SCRUM',
        searchParams: params,
      })
    ).toBe('/projects/SCRUM/board?tab=calendar&labels=bug');
  });

  it('builds backlog, member, and sprints project paths', () => {
    expect(
      buildGlobalFilterHref({ area: 'backlog', projectKey: 'SCRUM' })
    ).toBe('/projects/SCRUM/backlog');
    expect(buildGlobalFilterHref({ area: 'member', projectKey: 'SCRUM' })).toBe(
      '/projects/SCRUM/member'
    );
    expect(
      buildGlobalFilterHref({ area: 'sprints', projectKey: 'SCRUM' })
    ).toBe('/projects/SCRUM/sprints');
    expect(buildGlobalFilterHref({ area: 'sprints' })).toBe(
      '/projects/all/sprints'
    );
  });

  it('builds work-items project paths with sprint filter in query', () => {
    expect(buildGlobalFilterHref({ area: 'work-items' })).toBe(
      '/projects/all/work-items'
    );
    expect(
      buildGlobalFilterHref({ area: 'work-items', projectKey: 'MS' })
    ).toBe('/projects/MS/work-items');
    expect(
      buildGlobalFilterHref({
        area: 'work-items',
        projectKey: 'MS',
        sprintSlug: 'sprint-1',
      })
    ).toBe('/projects/MS/work-items?sprint=sprint-1');
  });
});

describe('projectKeyForId / sprintSlugForId', () => {
  it('resolves keys and slugs from collections', () => {
    expect(projectKeyForId([{ id: 'p1', key: 'SCRUM' }], 'p1')).toBe('SCRUM');
    expect(projectKeyForId([{ id: 'p1', key: 'SCRUM' }], 'missing')).toBeNull();
    expect(sprintSlugForId([{ id: 's1', slug: 'sprint-1' }], 's1')).toBe(
      'sprint-1'
    );
  });
});
