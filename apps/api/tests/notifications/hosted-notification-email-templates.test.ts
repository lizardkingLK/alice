import { WorkItemStatusEnum } from '@repo/types';
import { EmailTemplate } from '@repo/types/prisma';
import { describe, expect, it } from 'vitest';
import {
  buildHostedNotificationEmail,
  formatHostedStatusSummary,
  HOSTED_NOTIFICATION_TEMPLATE_ALIASES,
  type HostedNotificationEmailInput,
} from '../../src/routes/api/notifications/hosted-notification-email-templates';

const context = {
  recipientEmail: 'member@example.com',
  recipientName: 'Taylor',
  frontendUrl: 'https://alice.example/config?secret=value',
  notificationId: '11111111-1111-4111-8111-111111111111',
} as const;

const assignmentEvent = {
  version: 1,
  template: EmailTemplate.work_item_assignment,
  payload: {
    actorName: 'Alex',
    workItemId: 'work/item id',
    workItemTitle: 'Prepare launch',
  },
} as const;

const weeklyEvent = {
  version: 1,
  template: EmailTemplate.weekly_project_report,
  payload: {
    projectId: 'project/1',
    projectName: 'Apollo',
    weekLabel: '25 Nov - 1 Dec 2026',
    periodStart: '2026-11-25T00:00:00.000Z',
    periodEnd: '2026-12-01T23:59:59.999Z',
    totalCount: 40,
    completedCount: 30,
    completedThisWeekCount: 3,
    pendingCount: 10,
    createdCount: 5,
    overdueCount: 2,
    progressPercent: 75,
    statusSummary: {
      Done: 30,
      Testing: 2,
      InProgress: 4,
      ToDo: 4,
    },
  },
} as const;

function build(input: Partial<HostedNotificationEmailInput> = {}) {
  return buildHostedNotificationEmail({
    ...context,
    event: assignmentEvent,
    ...input,
  });
}

describe('hosted notification email templates', () => {
  it('defines the exact published aliases', () => {
    expect(HOSTED_NOTIFICATION_TEMPLATE_ALIASES).toEqual({
      [EmailTemplate.work_item_assignment]: 'work-item-assignment',
      [EmailTemplate.work_item_reassignment]: 'work-item-reassignment',
      [EmailTemplate.work_item_status_change]: 'work-item-status-change',
      [EmailTemplate.weekly_project_report]: 'weekly-project-report',
    });
  });

  it('maps assignment variables exactly', () => {
    expect(build()).toEqual({
      kind: 'resend-template',
      to: context.recipientEmail,
      templateAlias: 'work-item-assignment',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        WORK_ITEM_TITLE: 'Prepare launch',
        ACTOR_NAME: 'Alex',
        ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
      },
      idempotencyKey: `work-item-assignment:${context.notificationId}`,
    });
  });

  it('maps reassignment and unassignment without changing the recipient', () => {
    const event = {
      ...assignmentEvent,
      template: EmailTemplate.work_item_reassignment,
      payload: { ...assignmentEvent.payload, newAssigneeName: 'Morgan' },
    } as const;
    const reassigned = build({ event });
    const absent = build({
      event: { ...event, payload: assignmentEvent.payload },
    });
    const nullAssignee = build({
      event: { ...event, payload: { ...event.payload, newAssigneeName: null } },
    });

    expect(reassigned.templateAlias).toBe('work-item-reassignment');
    expect(reassigned.to).toBe(context.recipientEmail);
    expect(reassigned.templateVariables).toEqual({
      RECIPIENT_NAME: 'Taylor',
      WORK_ITEM_TITLE: 'Prepare launch',
      ACTOR_NAME: 'Alex',
      ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
      NEW_ASSIGNEE_NAME: 'Morgan',
    });
    expect(absent.templateVariables.NEW_ASSIGNEE_NAME).toBe('Unassigned');
    expect(nullAssignee.templateVariables.NEW_ASSIGNEE_NAME).toBe('Unassigned');
  });

  it.each([
    [WorkItemStatusEnum.Draft, 'Draft'],
    [WorkItemStatusEnum.New, 'New'],
    [WorkItemStatusEnum.ToDo, 'To Do'],
    [WorkItemStatusEnum.InProgress, 'In Progress'],
    [WorkItemStatusEnum.Testing, 'Testing'],
    [WorkItemStatusEnum.Done, 'Done'],
  ])('formats the %s status as %s', (status, label) => {
    const email = build({
      event: {
        ...assignmentEvent,
        template: EmailTemplate.work_item_status_change,
        payload: {
          ...assignmentEvent.payload,
          previousStatus: status,
          nextStatus: status,
        },
      },
    });

    expect(email.templateAlias).toBe('work-item-status-change');
    expect(email.templateVariables.PREVIOUS_STATUS).toBe(label);
    expect(email.templateVariables.NEXT_STATUS).toBe(label);
  });

  it('rejects an unsupported status explicitly', () => {
    expect(() =>
      build({
        event: {
          ...assignmentEvent,
          template: EmailTemplate.work_item_status_change,
          payload: {
            ...assignmentEvent.payload,
            previousStatus: 'Archived',
            nextStatus: WorkItemStatusEnum.Done,
          },
        },
      })
    ).toThrow('Unsupported work item status: Archived');
  });

  it('maps all weekly variables from the immutable snapshot', () => {
    const email = build({ event: weeklyEvent });

    expect(email.templateAlias).toBe('weekly-project-report');
    expect(email.templateVariables).toEqual({
      RECIPIENT_NAME: 'Taylor',
      PROJECT_NAME: 'Apollo',
      WEEK_LABEL: '25 Nov - 1 Dec 2026',
      COMPLETED_THIS_WEEK_COUNT: 3,
      CREATED_COUNT: 5,
      OVERDUE_COUNT: 2,
      PROGRESS_PERCENT: 75,
      COMPLETED_COUNT: 30,
      PENDING_COUNT: 10,
      TOTAL_COUNT: 40,
      STATUS_SUMMARY: 'To Do: 4 · In Progress: 4 · Testing: 2 · Done: 30',
      ACTION_URL: 'https://alice.example/projects/project%2F1',
    });
    for (const key of [
      'COMPLETED_THIS_WEEK_COUNT',
      'CREATED_COUNT',
      'OVERDUE_COUNT',
      'PROGRESS_PERCENT',
      'COMPLETED_COUNT',
      'PENDING_COUNT',
      'TOTAL_COUNT',
    ] as const) {
      expect(typeof email.templateVariables[key]).toBe('number');
    }
    expect(email.templateVariables.COMPLETED_THIS_WEEK_COUNT).not.toBe(
      email.templateVariables.COMPLETED_COUNT
    );
  });

  it('formats status summaries deterministically and handles an empty summary', () => {
    expect(
      formatHostedStatusSummary({
        Done: 7,
        Draft: 1,
        Testing: 3,
        InProgress: 2,
      })
    ).toBe('Draft: 1 · In Progress: 2 · Testing: 3 · Done: 7');
    expect(formatHostedStatusSummary({})).toBe('No work items');
  });

  it('preserves zero-valued statistics and accepts progress boundaries', () => {
    for (const progressPercent of [0, 100]) {
      const email = build({
        event: {
          ...weeklyEvent,
          payload: {
            ...weeklyEvent.payload,
            totalCount: 0,
            completedCount: 0,
            completedThisWeekCount: 0,
            pendingCount: 0,
            createdCount: 0,
            overdueCount: 0,
            progressPercent,
            statusSummary: {},
          },
        },
      });

      expect(email.templateVariables).toMatchObject({
        COMPLETED_THIS_WEEK_COUNT: 0,
        CREATED_COUNT: 0,
        OVERDUE_COUNT: 0,
        PROGRESS_PERCENT: progressPercent,
        COMPLETED_COUNT: 0,
        PENDING_COUNT: 0,
        TOTAL_COUNT: 0,
        STATUS_SUMMARY: 'No work items',
      });
    }
  });

  it.each([-1, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid progress percentages (%s)',
    (progressPercent) => {
      expect(() =>
        build({
          event: {
            ...weeklyEvent,
            payload: { ...weeklyEvent.payload, progressPercent },
          } as HostedNotificationEmailInput['event'],
        })
      ).toThrow();
    }
  );

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid weekly counts (%s)',
    (createdCount) => {
      expect(() =>
        build({
          event: {
            ...weeklyEvent,
            payload: { ...weeklyEvent.payload, createdCount },
          } as HostedNotificationEmailInput['event'],
        })
      ).toThrow();
    }
  );

  it('rejects missing required variables and invalid event data', () => {
    expect(() => build({ recipientName: ' \r\n ' })).toThrow(
      'Hosted template variable RECIPIENT_NAME is required.'
    );
    expect(() =>
      build({
        event: {
          ...assignmentEvent,
          payload: { ...assignmentEvent.payload, workItemTitle: '' },
        },
      })
    ).toThrow('Hosted template variable WORK_ITEM_TITLE is required.');
    expect(() =>
      build({
        event: {
          ...assignmentEvent,
          payload: { ...assignmentEvent.payload, actorName: '' },
        },
      })
    ).toThrow('Hosted template variable ACTOR_NAME is required.');
    expect(() =>
      build({
        event: {
          ...assignmentEvent,
          template: EmailTemplate.work_item_reassignment,
          payload: { ...assignmentEvent.payload, newAssigneeName: '' },
        },
      })
    ).toThrow('Hosted template variable NEW_ASSIGNEE_NAME is required.');
    expect(() =>
      build({
        event: {
          ...weeklyEvent,
          payload: { ...weeklyEvent.payload, projectName: '' },
        },
      })
    ).toThrow('Hosted template variable PROJECT_NAME is required.');
    expect(() =>
      build({
        event: {
          ...weeklyEvent,
          payload: { ...weeklyEvent.payload, weekLabel: '' },
        },
      })
    ).toThrow('Hosted template variable WEEK_LABEL is required.');
    expect(() =>
      build({
        event: {
          ...assignmentEvent,
          payload: { ...assignmentEvent.payload, workItemId: '' },
        },
      })
    ).toThrow();
  });

  it('rejects invalid status summary entries', () => {
    expect(() => formatHostedStatusSummary({ Archived: 1 })).toThrow(
      'Unsupported work item status: Archived'
    );
    expect(() => formatHostedStatusSummary({ Done: -1 })).toThrow(
      'Invalid status count for Done.'
    );
  });

  it('rejects invalid recipients and action URL configurations', () => {
    expect(() =>
      build({ recipientEmail: 'member@example.com\r\nBcc: bad@example.com' })
    ).toThrow('Recipient email is invalid.');
    expect(() => build({ frontendUrl: 'javascript:alert(1)' })).toThrow(
      'Alice frontend URL must use HTTP or HTTPS.'
    );
    expect(() => build({ frontendUrl: 'http://alice.example' })).toThrow(
      'Alice frontend URL must use HTTPS outside local development.'
    );
    expect(() =>
      build({ frontendUrl: 'https://alice:secret@alice.example' })
    ).toThrow('Alice frontend URL must not contain credentials.');
  });

  it('normalizes safe special characters without pre-escaping or header injection', () => {
    const email = build({
      recipientName: 'René & José',
      event: {
        ...assignmentEvent,
        payload: {
          ...assignmentEvent.payload,
          actorName: 'D’Arcy\r\nCc: bad@example.com',
          workItemTitle: 'Research & development — “Phase 2”',
        },
      },
    });

    expect(email.templateVariables).toMatchObject({
      RECIPIENT_NAME: 'René & José',
      ACTOR_NAME: 'D’Arcy Cc: bad@example.com',
      WORK_ITEM_TITLE: 'Research & development — “Phase 2”',
    });
    expect(email.templateVariables.RECIPIENT_NAME).not.toContain('&amp;');
  });

  it.each([
    ['recipientName', '<img src=x onerror=alert(1)>'],
    ['actorName', '<script>alert(1)</script>'],
    ['workItemTitle', 'Click <a href="https://evil.example">here</a>'],
  ])('rejects unsafe markup in %s', (field, value) => {
    const input =
      field === 'recipientName'
        ? { recipientName: value }
        : {
            event: {
              ...assignmentEvent,
              payload: { ...assignmentEvent.payload, [field]: value },
            },
          };

    expect(() => build(input as Partial<HostedNotificationEmailInput>)).toThrow(
      'contains unsafe markup'
    );
  });

  it('generates identical messages for identical immutable input', () => {
    const input = { ...context, event: weeklyEvent } as const;

    expect(buildHostedNotificationEmail(input)).toEqual(
      buildHostedNotificationEmail(input)
    );
  });
});
