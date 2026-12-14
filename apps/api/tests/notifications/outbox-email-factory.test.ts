import { describe, expect, it } from 'vitest';
import { EmailTemplate } from '@repo/types/prisma';
import { StoredEventOutboxEmailFactory } from '../../src/routes/api/notifications/outbox-email-factory';
import type { ClaimedEmailOutboxItem } from '../../src/routes/api/notifications/email-outbox-processor';
import { NOTIFICATION_EMAIL_DELIVERY_PROFILES } from '../../src/routes/api/notifications/notification-email-delivery';

const item: ClaimedEmailOutboxItem = {
  id: 'outbox-1',
  notificationId: '11111111-1111-4111-8111-111111111111',
  userId: 'user-1',
  recipientEmail: 'member@example.com',
  template: EmailTemplate.work_item_status_change,
  payload: {
    recipientName: 'Taylor',
    actorName: 'Snapshot actor',
    workItemId: 'work-item-1',
    workItemTitle: 'Snapshot title',
    previousStatus: 'ToDo',
    nextStatus: 'Done',
  },
  idempotencyKey:
    'work_item_status_change:11111111-1111-4111-8111-111111111111',
  attemptCount: 0,
  maxAttempts: 3,
};

describe('StoredEventOutboxEmailFactory', () => {
  it('renders exclusively from the claimed immutable payload', () => {
    const email = new StoredEventOutboxEmailFactory(
      'https://alice.example'
    ).build(item);

    expect(email.text).toContain('Snapshot actor changed "Snapshot title"');
    expect(email.text).toContain('from ToDo to Done');
    expect(email.text).toContain('/work-items/work-item-1');
    expect(email.kind).toBe('html');
    expect(email.idempotencyKey).toBe(
      `work-item-status-change:${item.notificationId}`
    );
  });

  it('renders a weekly report from its stored aggregate snapshot', () => {
    const email = new StoredEventOutboxEmailFactory(
      'https://alice.example'
    ).build({
      ...item,
      template: EmailTemplate.weekly_project_report,
      payload: {
        recipientName: 'Taylor',
        projectId: 'project-1',
        projectName: 'Apollo',
        weekLabel: '2026-11-09 to 2026-11-15',
        completedThisWeekCount: 3,
        createdCount: 5,
        overdueCount: 1,
        pendingCount: 7,
        progressPercent: 30,
        statusSummary: { Done: 3, ToDo: 7 },
        periodStart: '2026-11-09',
        periodEnd: '2026-11-15',
        totalCount: 10,
        completedCount: 3,
      },
    });

    expect(email.text).toContain('3 completed, 5 created, and 1 overdue');
    expect(email.text).toContain('7 pending; overall progress is 30%');
    expect(email.text).toContain('Done: 3, ToDo: 7');
  });

  it('rejects incomplete or extra snapshot fields instead of reconstructing them', () => {
    const factory = new StoredEventOutboxEmailFactory('https://alice.example');
    expect(() => factory.build({ ...item, payload: {} })).toThrow();
    expect(() =>
      factory.build({
        ...item,
        payload: {
          ...(item.payload as object),
          currentWorkItemTitle: 'Live title',
        },
      })
    ).toThrow();
  });

  it('uses the persisted hosted profile after current configuration changes', () => {
    const email = new StoredEventOutboxEmailFactory(
      'https://changed.example'
    ).build({
      ...item,
      idempotencyKey: `work-item-status-change:${item.notificationId}`,
      payload: {
        ...(item.payload as object),
        _delivery: {
          version: 1,
          profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted,
          frontendUrl: 'https://persisted.example',
          sender: 'Persisted <notifications@example.com>',
        },
      },
    });

    expect(email).toMatchObject({
      kind: 'resend-template',
      templateAlias: 'work-item-status-change',
      from: 'Persisted <notifications@example.com>',
      idempotencyKey: `work-item-status-change:${item.notificationId}`,
      templateVariables: {
        ACTION_URL: 'https://persisted.example/work-items/work-item-1',
      },
    });
  });

  it('uses the persisted legacy profile after hosted delivery is enabled', () => {
    const email = new StoredEventOutboxEmailFactory(
      'https://changed.example'
    ).build({
      ...item,
      idempotencyKey: `work-item-status-change:${item.notificationId}`,
      payload: {
        ...(item.payload as object),
        _delivery: {
          version: 1,
          profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy,
          frontendUrl: 'https://persisted.example',
          sender: 'Persisted <notifications@example.com>',
        },
      },
    });

    expect(email.kind).toBe('html');
    expect(email.from).toBe('Persisted <notifications@example.com>');
    expect(email.html).toContain(
      'https://persisted.example/work-items/work-item-1'
    );
  });

  it('uses the persisted hosted V2 request without rebuilding it', () => {
    const persistedVariables = {
      RECIPIENT_NAME: 'Taylor',
      RECIPIENT_NAME_HTML: 'Taylor',
      WORK_ITEM_TITLE: 'Use List<T>',
      WORK_ITEM_TITLE_HTML: 'Use List&lt;T&gt;',
      ACTOR_NAME: 'Snapshot actor',
      ACTOR_NAME_HTML: 'Snapshot actor',
      ACTION_URL: 'https://persisted.example/work-items/work-item-1',
      ACTION_URL_HTML: 'https://persisted.example/work-items/work-item-1',
      PREVIOUS_STATUS: 'To Do',
      PREVIOUS_STATUS_HTML: 'To Do',
      NEXT_STATUS: 'Done',
      NEXT_STATUS_HTML: 'Done',
    };
    const claimed = {
      ...item,
      idempotencyKey: `work-item-status-change-v2:${item.notificationId}`,
      payload: {
        ...(item.payload as object),
        _delivery: {
          version: 2,
          profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2,
          frontendUrl: 'https://persisted.example',
          sender: 'Persisted <notifications@example.com>',
          templateAlias: 'work-item-status-change-v2',
          templateVariables: persistedVariables,
        },
      },
    };

    const first = new StoredEventOutboxEmailFactory(
      'https://first.example'
    ).build(claimed);
    const second = new StoredEventOutboxEmailFactory(
      'https://second.example'
    ).build(claimed);

    expect(first).toEqual(second);
    expect(first).toMatchObject({
      kind: 'resend-template',
      templateAlias: 'work-item-status-change-v2',
      templateVariables: persistedVariables,
      from: 'Persisted <notifications@example.com>',
      idempotencyKey: `work-item-status-change-v2:${item.notificationId}`,
    });
  });

  it('rejects missing or mismatched hosted V2 request metadata', () => {
    const factory = new StoredEventOutboxEmailFactory('https://alice.example');
    const baseDelivery = {
      version: 2,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2,
      frontendUrl: 'https://alice.example',
      sender: 'Alice <notifications@example.com>',
      templateVariables: { WORK_ITEM_TITLE: 'Snapshot title' },
    } as const;
    const claimed = {
      ...item,
      idempotencyKey: `work-item-status-change-v2:${item.notificationId}`,
    };

    expect(() =>
      factory.build({
        ...claimed,
        payload: {
          ...(item.payload as object),
          _delivery: baseDelivery,
        },
      })
    ).toThrow('Notification email delivery metadata is invalid.');
    expect(() =>
      factory.build({
        ...claimed,
        payload: {
          ...(item.payload as object),
          _delivery: {
            ...baseDelivery,
            templateAlias: 'work-item-assignment-v2',
          },
        },
      })
    ).toThrow('Hosted V2 template contract is invalid.');
    expect(() =>
      factory.build({
        ...claimed,
        payload: {
          ...(item.payload as object),
          _delivery: {
            ...baseDelivery,
            templateAlias: 'work-item-status-change-v2',
          },
        },
      })
    ).toThrow('Hosted V2 template contract is invalid.');
  });

  it.each([
    null,
    {},
    { version: 2, profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy },
    { profile: 'unsupported_v1' },
    {
      version: 1,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted,
      frontendUrl: 'https://alice.example',
      sender: null,
      unexpected: true,
    },
  ])(
    'rejects malformed delivery metadata without falling back (%j)',
    (delivery) => {
      const factory = new StoredEventOutboxEmailFactory(
        'https://alice.example'
      );
      expect(() =>
        factory.build({
          ...item,
          payload: { ...(item.payload as object), _delivery: delivery },
        })
      ).toThrow();
    }
  );

  it('rejects a mismatched persisted provider idempotency key', () => {
    const factory = new StoredEventOutboxEmailFactory('https://alice.example');
    expect(() =>
      factory.build({
        ...item,
        payload: {
          ...(item.payload as object),
          _delivery: {
            version: 1,
            profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy,
            frontendUrl: 'https://alice.example',
            sender: 'Alice <notifications@example.com>',
          },
        },
      })
    ).toThrow('Notification email provider idempotency key is invalid.');
  });

  it('builds an identical hosted request input across retry-time config changes', () => {
    const claimed = {
      ...item,
      idempotencyKey: `work-item-status-change:${item.notificationId}`,
      payload: {
        ...(item.payload as object),
        _delivery: {
          version: 1,
          profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted,
          frontendUrl: 'https://persisted.example',
          sender: 'Persisted <notifications@example.com>',
        },
      },
    };

    expect(
      new StoredEventOutboxEmailFactory('https://first.example').build(claimed)
    ).toEqual(
      new StoredEventOutboxEmailFactory('https://second.example').build(claimed)
    );
  });
});
