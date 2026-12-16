import { describe, expect, it } from 'vitest';
import {
  globalBacklogHref,
  globalBoardHref,
  globalMemberHref,
  globalIssuesHref,
  globalSprintsHref,
  globalWorkItemsHref,
  projectScopedHref,
} from '@/app/projects/_helpers/project-tree-links';

describe('projectScopedHref', () => {
  it('builds the project hub', () => {
    expect(projectScopedHref({ projectKeyOrId: 'scrum' })).toBe(
      '/projects/SCRUM'
    );
  });

  it('builds board, backlog, member, work-items, and sprints under the project or all', () => {
    expect(projectScopedHref({ projectKeyOrId: 'SCRUM', area: 'board' })).toBe(
      '/projects/SCRUM/board'
    );
    expect(
      projectScopedHref({ projectKeyOrId: 'SCRUM', area: 'backlog' })
    ).toBe('/projects/SCRUM/backlog');
    expect(projectScopedHref({ projectKeyOrId: 'SCRUM', area: 'member' })).toBe(
      '/projects/SCRUM/member'
    );
    expect(projectScopedHref({ projectKeyOrId: 'all', area: 'board' })).toBe(
      '/projects/all/board'
    );
  });

  it('builds work-item and sprint summary-report paths with slugs', () => {
    expect(
      projectScopedHref({
        projectKeyOrId: 'SCRUM',
        area: 'work-items',
        workItemSlug: 'fix-login',
      })
    ).toBe('/projects/SCRUM/work-items/fix-login');
    expect(
      projectScopedHref({
        projectKeyOrId: 'SCRUM',
        area: 'sprints',
        sprintSlug: 'sprint-1',
        summaryReport: true,
      })
    ).toBe('/projects/SCRUM/sprints/sprint-1/summary-report');
    expect(
      projectScopedHref({
        projectKeyOrId: 'SCRUM',
        area: 'work-items',
        sprintSlug: 'sprint-1',
        workItemSlug: 'fix-login',
      })
    ).toBe('/projects/SCRUM/sprints/sprint-1/work-items/fix-login');
  });
});

describe('global filter path hrefs', () => {
  it('builds /projects/all/<area> when no project key is provided', () => {
    expect(globalBoardHref()).toBe('/projects/all/board');
    expect(globalBacklogHref()).toBe('/projects/all/backlog');
    expect(globalMemberHref()).toBe('/projects/all/member');
    expect(globalWorkItemsHref()).toBe('/projects/all/work-items');
    expect(globalIssuesHref()).toBe('/projects/all/issues');
    expect(globalSprintsHref()).toBe('/projects/all/sprints');
  });

  it('builds project-rooted paths with sprint filters in query params', () => {
    expect(globalBoardHref({ projectKey: 'scrum' })).toBe(
      '/projects/SCRUM/board'
    );
    expect(
      globalBoardHref({ projectKey: 'SCRUM', sprintSlug: 'sprint-1' })
    ).toBe('/projects/SCRUM/board?sprint=sprint-1');
    expect(globalBacklogHref({ projectKey: 'SCRUM' })).toBe(
      '/projects/SCRUM/backlog'
    );
    expect(globalMemberHref({ projectKey: 'SCRUM' })).toBe(
      '/projects/SCRUM/member'
    );
    expect(globalWorkItemsHref({ projectKey: 'MS' })).toBe(
      '/projects/MS/work-items'
    );
    expect(
      globalWorkItemsHref({ projectKey: 'MS', sprintSlug: 'sprint-1' })
    ).toBe('/projects/MS/work-items?sprint=sprint-1');
    expect(globalSprintsHref({ projectKey: 'MS' })).toBe(
      '/projects/MS/sprints'
    );
    expect(globalIssuesHref({ projectKey: 'MS' })).toBe('/projects/MS/issues');
  });
});
