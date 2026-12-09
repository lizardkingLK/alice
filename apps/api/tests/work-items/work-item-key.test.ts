import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
});

import {
  createWorkItemBodySchema,
  formatWorkItemKey,
  patchWorkItemBodySchema,
  workItemDetailSelect,
  workItemListSelect,
  workItemListSelectWithDescription,
  withWorkItemKeyDtoField,
  workItemPmExternalFromJiraKey,
  type Database,
} from '@repo/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  WorkItemRepository,
  mapPrismaWorkItemDetailRow,
  mapPrismaWorkItemListRow,
  mapPrismaWorkItemMutationRow,
} from '../../src/routes/api/work-items/work-items.repository';
import { createWorkItemListRow } from '../factories/work-item.factory';

const { createMock, updateManyMock, findUniqueMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  updateManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    work_items: {
      create: createMock,
      updateMany: updateManyMock,
      findUnique: findUniqueMock,
    },
  },
}));

vi.mock('../../src/lib/entity-slug', () => ({
  allocateWorkItemSlug: vi.fn().mockResolvedValue('ship-it'),
}));

const repository = new WorkItemRepository({} as SupabaseClient<Database>);
const ACTOR = 'actor-1';
const LOCK = '2026-08-31T06:00:00.123456+00:00';
const ID = '22222222-2222-4222-8222-222222222222';
const PROJECT_ID = '33333333-3333-4333-8333-333333333333';

describe('formatWorkItemKey', () => {
  it('formats <project key>-<number>', () => {
    expect(formatWorkItemKey('PBD', 13)).toBe('PBD-13');
  });

  it('trims the project key', () => {
    expect(formatWorkItemKey(' PBD ', 1)).toBe('PBD-1');
  });

  it.each([
    [null, 1],
    [undefined, 1],
    ['', 1],
    ['   ', 1],
    ['PBD', 0],
    ['PBD', -3],
    ['PBD', 1.5],
    ['PBD', Number.NaN],
    ['PBD', null],
    ['PBD', undefined],
  ])('returns null for key=%j number=%j', (key, num) => {
    expect(formatWorkItemKey(key, num)).toBeNull();
  });

  it('derives the key from the current project key on a row', () => {
    const row = { work_item_number: 7, project: { key: 'NEW' } };
    expect(withWorkItemKeyDtoField(row).work_item_key).toBe('NEW-7');
    expect(
      withWorkItemKeyDtoField({ work_item_number: 7, project: null })
        .work_item_key
    ).toBeNull();
  });
});

describe('work item selects', () => {
  it('select the counter and current project key, never the project counter', () => {
    expect(workItemListSelect.work_item_number).toBe(true);
    expect(workItemListSelect.project).toEqual({ select: { key: true } });
    expect(workItemListSelectWithDescription.work_item_number).toBe(true);
    expect(workItemDetailSelect.work_item_number).toBe(true);
    expect(JSON.stringify(workItemDetailSelect)).not.toContain(
      'last_work_item_number'
    );
  });
});

describe('response mapping', () => {
  it('list mapper exposes number and key, keeps UUID and Jira key apart', () => {
    const row = createWorkItemListRow({
      pm_external: workItemPmExternalFromJiraKey('JIRA-99') as never,
    });
    const mapped = mapPrismaWorkItemListRow(row);

    expect(mapped.id).toBe(ID);
    expect(mapped.work_item_number).toBe(13);
    expect(mapped.work_item_key).toBe('PBD-13');
    expect('project' in mapped).toBe(false);
    expect(mapped.pm_external).toEqual(
      workItemPmExternalFromJiraKey('JIRA-99')
    );
  });

  it('detail mapper keeps the project embed and adds the key', () => {
    const row = {
      ...createWorkItemListRow(),
      description: null,
      project: { id: PROJECT_ID, key: 'PBD', name: 'Project' },
      sprint: null,
    };
    const mapped = mapPrismaWorkItemDetailRow(row);
    expect(mapped.work_item_key).toBe('PBD-13');
    expect(mapped.project).toEqual(row.project);
  });

  it('mutation mapper adds key, Jira alias and drops the project embed', () => {
    const mapped = mapPrismaWorkItemMutationRow({
      ...createWorkItemListRow({
        pm_external: workItemPmExternalFromJiraKey('JIRA-99') as never,
      }),
      description: null,
    });
    expect(mapped.work_item_number).toBe(13);
    expect(mapped.work_item_key).toBe('PBD-13');
    expect(mapped.jira_issue_key).toBe('JIRA-99');
    expect(mapped).not.toHaveProperty('project');
  });
});

describe('WorkItemRepository mutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('create returns the database-allocated number and never writes one', async () => {
    createMock.mockResolvedValue({ id: ID });
    findUniqueMock.mockResolvedValue({
      ...createWorkItemListRow({ work_item_number: 14 }),
      description: null,
    });

    const result = await repository.create({
      title: 'Ship it',
      project_id: PROJECT_ID,
      type: 'Task',
      createdBy: ACTOR,
      ...({ work_item_number: 999 } as object),
    } as never);

    const data = createMock.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('work_item_number');
    expect(data).not.toHaveProperty('last_work_item_number');
    expect(result.work_item_number).toBe(14);
    expect(result.work_item_key).toBe('PBD-14');
  });

  it('update never writes the counters and does not change them', async () => {
    updateManyMock.mockResolvedValue({ count: 1 });
    findUniqueMock.mockResolvedValue({
      ...createWorkItemListRow(),
      description: null,
    });

    await repository.update({
      id: ID,
      project_id: PROJECT_ID,
      title: 'Renamed',
      type: 'Task',
      status: 'New',
      board_column_id: null,
      updatedBy: ACTOR,
      expectedUpdatedAt: LOCK,
      current: { status: 'New', state: null, board_column_id: null } as never,
      ...({ work_item_number: 999, last_work_item_number: 999 } as object),
    } as never);

    const data = updateManyMock.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('work_item_number');
    expect(data).not.toHaveProperty('last_work_item_number');
  });

  it('project move returns the newly allocated destination identifier', async () => {
    updateManyMock.mockResolvedValue({ count: 1 });
    findUniqueMock.mockResolvedValue({
      ...createWorkItemListRow({
        project_id: 'dest-project',
        work_item_number: 2,
        project: { key: 'DST' },
      }),
      description: null,
    });

    const result = await repository.update({
      id: ID,
      project_id: 'dest-project',
      title: 'Moved',
      type: 'Task',
      status: 'New',
      board_column_id: null,
      updatedBy: ACTOR,
      expectedUpdatedAt: LOCK,
      current: { status: 'New', state: null, board_column_id: null } as never,
    } as never);

    expect(result.work_item_number).toBe(2);
    expect(result.work_item_key).toBe('DST-2');
  });
});

describe('client input protection', () => {
  const base = {
    title: 'T',
    project_id: PROJECT_ID,
    type: 'Task',
  };

  it('strips client-supplied counters from create bodies', () => {
    const parsed = createWorkItemBodySchema.safeParse({
      ...base,
      work_item_number: 5,
      work_item_key: 'X-5',
      last_work_item_number: 50,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty('work_item_number');
      expect(parsed.data).not.toHaveProperty('work_item_key');
      expect(parsed.data).not.toHaveProperty('last_work_item_number');
    }
  });

  it('strips client-supplied counters from patch bodies', () => {
    const parsed = patchWorkItemBodySchema.safeParse({
      title: 'T',
      expectedUpdatedAt: LOCK,
      work_item_number: 5,
      last_work_item_number: 50,
    });
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty('work_item_number');
      expect(parsed.data).not.toHaveProperty('last_work_item_number');
    }
  });
});
