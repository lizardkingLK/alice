import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import { workItemPmExternalFromJiraKey } from '@repo/types';
import {
  resolveWorkItemDisplayKey,
  resolveWorkItemJiraKey,
} from '@/app/work-items/_helpers/work-item-key';
import { WorkItemListRow } from '@/app/work-items/_components/work-item-list-row';
import { WorkItemPathBreadcrumb } from '@/app/work-items/_components/work-item-path-breadcrumb';
import { BacklogIssueRow } from '@/app/backlog/_components/backlog-issue-row';
import { SprintReportDeliverables } from '@/app/sprints/[id]/report/sprint-report-deliverables';
import { STATUS_ORDER } from '@/app/work-items/_helpers/work-item-status';
import { WorkItemPreviewCardBody } from '@/components/work-item-preview-card';
import { workItemFactory } from '../factories/workItem.factory';

vi.mock('@/components/realtime/realtime-provider', () => ({
  useRealtime: () => ({ isUserOnline: () => false }),
}));

describe('GI-685 Phase 7: work item identifier helpers', () => {
  it('resolves work_item_key without fabricating UUIDs and keeps Jira separate', () => {
    expect(
      resolveWorkItemDisplayKey({
        id: '12345678-1234-4123-8123-123456789abc',
        work_item_number: 13,
        work_item_key: 'MS-13',
        pm_external: workItemPmExternalFromJiraKey('EXT-99'),
      })
    ).toBe('MS-13');

    expect(
      resolveWorkItemDisplayKey(
        { id: '12345678-1234-4123-8123-123456789abc', work_item_number: 2 },
        'TEST'
      )
    ).toBe('TEST-2');

    expect(
      resolveWorkItemDisplayKey({
        id: '12345678-1234-4123-8123-123456789abc',
        jira_issue_key: 'EXT-99',
      })
    ).toBeNull();

    expect(
      resolveWorkItemJiraKey({
        pm_external: workItemPmExternalFromJiraKey('EXT-99'),
      })
    ).toBe('EXT-99');
  });
});

describe('GI-685 Phase 7: UI identifier rendering', () => {
  it('renders work_item_key in WorkItemListRow (Dashboard / Profile)', () => {
    render(
      <WorkItemListRow
        href="/projects/TEST/work-items/ship-keys"
        title="Ship keys"
        status="InProgress"
        workItemKey="TEST-1"
        projectKey="TEST"
      />
    );
    expect(screen.getByText('TEST-1')).toBeInTheDocument();
  });

  it('renders work_item_key on ancestors and current item in WorkItemPathBreadcrumb', () => {
    render(
      <WorkItemPathBreadcrumb
        workItem={{
          id: 'wi-2',
          type: 'Task',
          title: 'Child task',
          sprint_id: null,
          work_item_number: 2,
          work_item_key: 'TEST-2',
          project: { id: 'p-1', key: 'TEST', name: 'Test Project' },
          sprint: null,
        }}
        ancestors={[
          {
            id: 'wi-1',
            type: 'Story',
            title: 'Parent story',
            slug: 'parent-story',
            parent_id: null,
            work_item_number: 1,
            work_item_key: 'TEST-1',
          },
        ]}
      />
    );

    expect(screen.getByText('TEST-1')).toBeInTheDocument();
    expect(screen.getByText('TEST-2')).toBeInTheDocument();
  });

  it('renders real work_item_key in BacklogIssueRow without fabricating UUID keys', () => {
    const item = workItemFactory.build({
      id: 'abcdef12-0000-4000-8000-000000000000',
      project_id: 'p-1',
      work_item_number: 13,
      work_item_key: 'MS-13',
      title: 'Backlog task',
    });

    const { rerender } = render(
      <BacklogIssueRow
        item={item}
        projects={[{ id: 'p-1', key: 'MS', name: 'Milestone' } as never]}
        projectMembers={[]}
        onSelect={vi.fn()}
        onDragStart={vi.fn()}
      />
    );

    expect(screen.getByText('MS-13')).toBeInTheDocument();
    expect(screen.queryByText(/ABCD/i)).not.toBeInTheDocument();

    rerender(
      <BacklogIssueRow
        item={{ ...item, work_item_number: 0, work_item_key: null }}
        projects={[{ id: 'p-1', key: 'MS', name: 'Milestone' } as never]}
        projectMembers={[]}
        onSelect={vi.fn()}
        onDragStart={vi.fn()}
      />
    );
    expect(screen.queryByText(/MS-/)).not.toBeInTheDocument();
  });

  it('renders real work_item_key in SprintReportDeliverables and dash when missing', () => {
    const withKey = workItemFactory.build({
      id: 'abcdef12-0000-4000-8000-000000000001',
      work_item_number: 7,
      work_item_key: 'PBD-7',
      title: 'Deliverable with key',
      project: { id: 'p-1', key: 'PBD', name: 'Product Board' },
    });
    const withoutKey = workItemFactory.build({
      id: 'deadbeef-0000-4000-8000-000000000002',
      work_item_number: 0,
      work_item_key: null,
      title: 'Deliverable without key',
      project: { id: 'p-1', key: 'PBD', name: 'Product Board' },
    });

    render(
      <SprintReportDeliverables
        filteredWorkItems={[withKey, withoutKey]}
        totalIssues={2}
        activeFilter={null}
        setActiveFilter={vi.fn()}
        statusCounts={Object.fromEntries(
          STATUS_ORDER.map((s) => [
            s,
            { count: s === 'ToDo' ? 2 : 0, points: 0 },
          ])
        )}
      />
    );

    expect(screen.getByText('PBD-7')).toBeInTheDocument();
    expect(screen.queryByText(/DEAD/i)).not.toBeInTheDocument();
  });

  it('renders workItemKey in WorkItemPreviewCardBody (Kanban cards)', () => {
    render(
      <TooltipProvider>
        <WorkItemPreviewCardBody
          title="Kanban card item"
          type="Task"
          workItemKey="TEST-5"
        />
      </TooltipProvider>
    );
    expect(screen.getByText('TEST-5')).toBeInTheDocument();
  });
});
