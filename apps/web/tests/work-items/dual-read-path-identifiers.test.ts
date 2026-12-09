import { describe, expect, it } from 'vitest';
import {
  WORK_ITEM_LIST_POSTGREST_COLUMNS,
  WORK_ITEM_PROJECT_KEY_POSTGREST_SELECT,
  workItemListPostgrestSelect,
  workItemPmExternalFromJiraKey,
} from '@repo/types';
import {
  mapSupabaseWorkItemDetailRow,
  mapSupabaseWorkItemListRow,
} from '@/app/work-items/_services/work-items.reads.supabase.server';
import { mapWorkItemApiRow } from '@/app/work-items/_services/work-items.reads.api.server';
import {
  WORK_ITEM_ANCESTOR_EMBED_SELECT,
  flattenWorkItemAncestorEmbed,
} from '@/app/work-items/_helpers/work-item-ancestors';
import { parseBacklogWorkspaceBundle } from '@/app/backlog/_helpers/backlog-workspace-bundle';
import { mapCommentWorkItemOption } from '@/app/comments/_services/comments.mutations.shared';
import { formatCalendarWorkItemDisplayKey } from '@/app/calendar/_components/calendar-utils';
import {
  applyRealtimeWorkItemRow,
  mergeWorkItemRealtimeRow,
  normalizeWorkItemRealtimeRow,
} from '@/lib/work-items/apply-realtime-work-item-row';
import {
  applyProjectWorkflowUpdate,
  evaluateProjectBaselineFocusChange,
  isCounterOnlyProjectRealtimeUpdate,
} from '@/lib/soft-invalidate/soft-invalidate-project-row';
import { applyRealtimeBoardRow } from '@/app/board/_hooks/use-board-work-items-realtime';
import { workItemFactory } from '../factories/workItem.factory';

describe('GI-685 Phase 6: Prisma / Supabase read-path parity', () => {
  it('PostgREST list select includes work_item_number and project key, never last_work_item_number', () => {
    expect(WORK_ITEM_LIST_POSTGREST_COLUMNS).toContain('work_item_number');
    const select = workItemListPostgrestSelect(false);
    expect(select).toContain(WORK_ITEM_PROJECT_KEY_POSTGREST_SELECT);
    expect(select).not.toContain('last_work_item_number');
  });

  it('produces identical list DTO fields from Supabase and Prisma API adapters while keeping Jira separate', () => {
    const pmExternal = workItemPmExternalFromJiraKey('EXT-99');
    const base = workItemFactory.build({
      id: 'wi-13',
      project_id: 'proj-1',
      work_item_number: 13,
      pm_external: pmExternal,
      jira_issue_key: undefined,
      work_item_key: undefined,
      due_date: '2026-09-15',
      done_at: null,
      created_at: '2026-08-01T00:00:00.000Z',
      updated_at: '2026-08-01T00:00:00.000Z',
    });

    const fromSupabase = mapSupabaseWorkItemListRow({
      ...base,
      project: { key: 'PBD' },
    });
    const fromApi = mapWorkItemApiRow({
      ...base,
      work_item_key: 'PBD-13',
      due_date: '2026-09-15T00:00:00.000Z',
    });

    expect(fromSupabase.work_item_number).toBe(13);
    expect(fromSupabase.work_item_key).toBe('PBD-13');
    expect(fromSupabase.jira_issue_key).toBe('EXT-99');
    expect('project' in fromSupabase).toBe(false);

    expect(fromApi.work_item_number).toBe(fromSupabase.work_item_number);
    expect(fromApi.work_item_key).toBe(fromSupabase.work_item_key);
    expect(fromApi.jira_issue_key).toBe(fromSupabase.jira_issue_key);
    expect(fromApi.due_date).toBe(fromSupabase.due_date);
  });

  it('derives work_item_key on detail rows and keeps the full project embed', () => {
    const detail = mapSupabaseWorkItemDetailRow(
      workItemFactory.build({
        work_item_number: 7,
        pm_external: workItemPmExternalFromJiraKey('JIRA-7'),
        project: { id: 'proj-1', key: 'ALICE', name: 'Alice' },
      })
    );

    expect(detail.work_item_number).toBe(7);
    expect(detail.work_item_key).toBe('ALICE-7');
    expect(detail.jira_issue_key).toBe('JIRA-7');
    expect(detail.project).toEqual({
      id: 'proj-1',
      key: 'ALICE',
      name: 'Alice',
    });
  });
});

describe('GI-685 Phase 6: specialized read-path identifiers', () => {
  it('parses backlog bundle RPC work items with work_item_number, derived work_item_key, and separate Jira key', () => {
    const parsed = parseBacklogWorkspaceBundle({
      work_items: [
        {
          id: 'wi-1',
          project_id: 'proj-1',
          work_item_number: 13,
          project_key: 'PBD',
          jira_issue_key: 'EXT-101',
          title: 'Ship backlog key',
          type: 'Task',
        },
        {
          id: 'wi-pre-migration',
          project_id: 'proj-1',
          title: 'Legacy RPC row without work_item_number',
          type: 'Task',
        },
      ],
      sprints: [],
      team_capacities: [],
    });

    expect(parsed).not.toBeNull();
    expect(parsed!.workItems[0]).toMatchObject({
      id: 'wi-1',
      work_item_number: 13,
      work_item_key: 'PBD-13',
      jira_issue_key: 'EXT-101',
    });
    expect('project_key' in parsed!.workItems[0]!).toBe(false);
    expect(parsed!.workItems[1]?.work_item_key).toBeUndefined();
  });

  it('hydrates ancestor chain with work_item_number and work_item_key', () => {
    expect(WORK_ITEM_ANCESTOR_EMBED_SELECT).toContain('work_item_number');
    expect(WORK_ITEM_ANCESTOR_EMBED_SELECT).toContain('project:projects(key)');

    const ancestors = flattenWorkItemAncestorEmbed({
      id: 'story-1',
      work_item_number: 12,
      type: 'Story',
      title: 'Parent Story',
      slug: 'parent-story',
      parent_id: 'epic-1',
      project: { key: 'PBD' },
      parent: {
        id: 'epic-1',
        work_item_number: 3,
        type: 'Epic',
        title: 'Root Epic',
        slug: 'root-epic',
        parent_id: null,
        project: { key: 'PBD' },
      },
    });

    expect(ancestors).toEqual([
      expect.objectContaining({
        id: 'epic-1',
        work_item_number: 3,
        work_item_key: 'PBD-3',
      }),
      expect.objectContaining({
        id: 'story-1',
        work_item_number: 12,
        work_item_key: 'PBD-12',
      }),
    ]);
  });

  it('maps comment work-item selector options using work_item_key while separating Jira key', () => {
    const option = mapCommentWorkItemOption({
      id: 'wi-abc',
      work_item_number: 22,
      title: 'Fix selector',
      type: 'Task',
      project_id: 'proj-1',
      pm_external: workItemPmExternalFromJiraKey('JIRA-500'),
      priority: 'medium',
      project: { key: 'PBD', name: 'Product Board' },
    });

    expect(option.work_item_number).toBe(22);
    expect(option.work_item_key).toBe('PBD-22');
    expect(option.key).toBe('PBD-22');
    expect(option.jira_issue_key).toBe('JIRA-500');
  });

  it('formats calendar work-item display key from current project key and number instead of UUID slice', () => {
    const item = workItemFactory.build({
      id: '12345678-1234-4123-8123-123456789abc',
      project_id: 'proj-1',
      work_item_number: 9,
      work_item_key: undefined,
    });

    expect(
      formatCalendarWorkItemDisplayKey(item, [{ id: 'proj-1', key: 'PBD' }])
    ).toBe('PBD-9');
  });
});

describe('GI-685 Phase 6: Realtime normalization for creation and movement', () => {
  it('normalizes a Realtime INSERT row with derived work_item_key and separate Jira key', () => {
    const normalized = normalizeWorkItemRealtimeRow(
      {
        id: 'wi-new',
        project_id: 'proj-1',
        work_item_number: 42,
        pm_external: workItemPmExternalFromJiraKey('JIRA-42'),
      },
      { resolveProjectKey: new Map([['proj-1', 'PBD']]) }
    );

    expect(normalized.work_item_number).toBe(42);
    expect(normalized.work_item_key).toBe('PBD-42');
    expect(normalized.jira_issue_key).toBe('JIRA-42');
  });

  it('recomputes work_item_key and clears stale project embed when a Realtime UPDATE moves a work item across projects', () => {
    const current = workItemFactory.build({
      id: 'wi-move',
      project_id: 'proj-src',
      work_item_number: 5,
      work_item_key: 'SRC-5',
      project: { id: 'proj-src', key: 'SRC', name: 'Source' },
      pm_external: workItemPmExternalFromJiraKey('EXT-5'),
      jira_issue_key: 'EXT-5',
      updated_at: '2026-08-01T00:00:00.000Z',
    });

    const merged = mergeWorkItemRealtimeRow(
      current,
      {
        id: 'wi-move',
        project_id: 'proj-dst',
        work_item_number: 18,
        status: 'InProgress',
        updated_at: '2026-08-02T00:00:00.000Z',
      },
      ['status'],
      {
        resolveProjectKey: new Map([
          ['proj-src', 'SRC'],
          ['proj-dst', 'DST'],
        ]),
      }
    );

    expect(merged.project_id).toBe('proj-dst');
    expect(merged.work_item_number).toBe(18);
    expect(merged.work_item_key).toBe('DST-18');
    expect(merged.project).toBeUndefined();
    expect(merged.jira_issue_key).toBe('EXT-5');
  });

  it('preserves existing work_item_key on same-project status Realtime updates', () => {
    const current = workItemFactory.build({
      id: 'wi-stay',
      project_id: 'proj-1',
      work_item_number: 13,
      work_item_key: 'PBD-13',
      updated_at: '2026-08-01T00:00:00.000Z',
    });

    const updated = applyRealtimeWorkItemRow(
      [current],
      {
        id: 'wi-stay',
        status: 'Done',
        updated_at: '2026-08-02T00:00:00.000Z',
      },
      ['status']
    );

    expect(updated?.[0]?.work_item_number).toBe(13);
    expect(updated?.[0]?.work_item_key).toBe('PBD-13');
  });

  it('recomputes destination work_item_key via applyRealtimeBoardRow when resolveProjectKey is wired', () => {
    const current = workItemFactory.build({
      id: 'wi-board-move',
      project_id: 'proj-src',
      work_item_number: 4,
      work_item_key: 'SRC-4',
      updated_at: '2026-08-01T00:00:00.000Z',
    });

    const updated = applyRealtimeBoardRow(
      [current],
      {
        id: 'wi-board-move',
        project_id: 'proj-dst',
        work_item_number: 19,
        status: 'InProgress',
        updated_at: '2026-08-02T00:00:00.000Z',
      },
      {
        resolveProjectKey: new Map([
          ['proj-src', 'SRC'],
          ['proj-dst', 'DST'],
        ]),
      }
    );

    expect(updated?.[0]?.project_id).toBe('proj-dst');
    expect(updated?.[0]?.work_item_number).toBe(19);
    expect(updated?.[0]?.work_item_key).toBe('DST-19');
  });
});

describe('GI-685 Phase 6: Project key changes and counter-only project Realtime updates', () => {
  const baseline = {
    key: 'PBD',
    stamp: 'null',
    updatedAt: '2026-08-01T00:00:00.000Z',
  };

  it('ignores counter-only last_work_item_number Realtime updates without invalidating', () => {
    const row = {
      id: 'proj-1',
      key: 'PBD',
      updated_at: '2026-08-01T00:00:00.000Z',
      updated_by: 'other-user',
      workflow_config: null,
      last_work_item_number: 14,
    };
    const oldRow = {
      id: 'proj-1',
      last_work_item_number: 13,
    };

    const result = applyProjectWorkflowUpdate({
      row,
      baseline,
      viewerUserId: 'viewer-1',
      oldRow,
    });

    expect(
      isCounterOnlyProjectRealtimeUpdate({
        row,
        baseline,
        oldRow,
      })
    ).toBe(true);
    expect(result.isCounterOnly).toBe(true);
    expect(result.shouldInvalidate).toBe(false);
    expect(result.keyChanged).toBe(false);
    expect(result.workflowChanged).toBe(false);
  });

  it('detects project key changes from another user and triggers invalidation', () => {
    const result = applyProjectWorkflowUpdate({
      row: {
        id: 'proj-1',
        key: 'NEWKEY',
        updated_at: '2026-08-02T00:00:00.000Z',
        updated_by: 'other-user',
        workflow_config: null,
      },
      baseline,
      viewerUserId: 'viewer-1',
    });

    expect(result.keyChanged).toBe(true);
    expect(result.shouldInvalidate).toBe(true);
    expect(result.isCounterOnly).toBe(false);
    expect(result.nextBaseline.key).toBe('NEWKEY');
  });

  it('tracks keyChanged for the editing viewer while skipping the stale banner', () => {
    const result = applyProjectWorkflowUpdate({
      row: {
        id: 'proj-1',
        key: 'NEWKEY',
        updated_at: '2026-08-02T00:00:00.000Z',
        updated_by: 'viewer-1',
        workflow_config: null,
      },
      baseline,
      viewerUserId: 'viewer-1',
    });

    expect(result.keyChanged).toBe(true);
    expect(result.shouldInvalidate).toBe(false);
    expect(result.nextBaseline.key).toBe('NEWKEY');
  });

  it('detects project key changes on visibility/focus baseline refresh and ignores unchanged counter bumps', () => {
    const unchanged = evaluateProjectBaselineFocusChange(baseline, {
      ...baseline,
    });
    expect(unchanged).toEqual({
      workflowChanged: false,
      keyChanged: false,
      shouldInvalidate: false,
    });

    const keyChanged = evaluateProjectBaselineFocusChange(baseline, {
      ...baseline,
      key: 'RENAMED',
      updatedAt: '2026-08-03T00:00:00.000Z',
    });
    expect(keyChanged).toEqual({
      workflowChanged: false,
      keyChanged: true,
      shouldInvalidate: true,
    });
  });
});
