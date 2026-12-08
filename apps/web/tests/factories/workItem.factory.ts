import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';

const defaultAssignee = {
  id: 'user-123',
  name: 'Erlich Bachman',
  email: 'erlich@bachmanity.com',
  profile_picture: null,
};

export const workItemFactory = {
  build(overrides: Partial<DbWorkItem> = {}): DbWorkItem {
    return {
      id: 'wi-1',
      title: 'Implement dashboard filters',
      slug: 'implement-dashboard-filters',
      work_item_number: 1,
      type: 'Task',
      status: 'ToDo',
      state: null,
      board_column_id: null,
      priority: 'medium',
      project_id: 'proj-1',
      assignee_id: defaultAssignee.id,
      reporter_id: null,
      parent_id: null,
      sprint_id: null,
      story_points: null,
      done_at: null,
      description: null,
      due_date: '2026-07-31',
      created_at: '2026-07-09T10:00:00Z',
      updated_at: '2026-07-09T10:00:00Z',
      created_by: null,
      updated_by: null,
      pm_external: null,
      jira_issue_key: null,
      labels: [],
      record_status: 'active',
      assignee: defaultAssignee,
      reporter: null,
      ...overrides,
    };
  },

  buildList(count: number, overrides: Partial<DbWorkItem> = {}): DbWorkItem[] {
    return Array.from({ length: count }, (_, index) =>
      workItemFactory.build({
        id: `wi-${index + 1}`,
        title: `Work Item ${index + 1}`,
        ...overrides,
      })
    );
  },
};
