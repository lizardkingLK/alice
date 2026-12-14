vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EmailOutboxStatus,
  EmailTemplate,
  NotificationType,
} from '@repo/types/prisma';
import { PrismaEmailOutboxRepository } from '../../src/routes/api/notifications/email-outbox.repository';
import { NOTIFICATION_EMAIL_DELIVERY_PROFILES } from '../../src/routes/api/notifications/notification-email-delivery';

const notificationId = '11111111-1111-4111-8111-111111111111';

describe('PrismaEmailOutboxRepository', () => {
  const queryRaw = vi.fn();
  const notificationFindUnique = vi.fn();
  const userFindFirst = vi.fn();
  const outboxUpsert = vi.fn();
  const outboxUpdateMany = vi.fn();
  const client = {
    $queryRaw: queryRaw,
    notifications: { findUnique: notificationFindUnique },
    users: { findFirst: userFindFirst },
    email_outbox: { upsert: outboxUpsert, updateMany: outboxUpdateMany },
  };

  const legacyDeliveryConfig = {
    metadataWritesEnabled: true,
    profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy,
    frontendUrl: 'https://alice.example',
    sender: 'Alice <notifications@example.com>',
  } as const;
  const repository = new PrismaEmailOutboxRepository(
    client as never,
    legacyDeliveryConfig
  );

  beforeEach(() => {
    vi.clearAllMocks();
    notificationFindUnique.mockResolvedValue({
      user_id: 'user-1',
      type: NotificationType.assign,
      related_item_id: 'work-item-1',
    });
    userFindFirst.mockResolvedValue({
      id: 'user-1',
      email: 'member@example.com',
      name: 'Taylor',
      notification_email_preference: null,
    });
    outboxUpsert.mockResolvedValue({ id: 'outbox-1' });
    outboxUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('creates an idempotent outbox row from the persisted notification', async () => {
    await expect(
      repository.createForNotification({
        notificationId,
        template: EmailTemplate.work_item_assignment,
        payload: { workItemId: 'work-item-1' },
      })
    ).resolves.toEqual({ id: 'outbox-1' });

    expect(outboxUpsert).toHaveBeenCalledWith({
      where: { notification_id: notificationId },
      update: {},
      create: expect.objectContaining({
        notification_id: notificationId,
        user_id: 'user-1',
        recipient_email: 'member@example.com',
        template: EmailTemplate.work_item_assignment,
        idempotency_key: `work-item-assignment:${notificationId}`,
        payload: {
          workItemId: 'work-item-1',
          recipientName: 'Taylor',
          _delivery: {
            version: 1,
            profile: 'legacy_html_v1',
            frontendUrl: 'https://alice.example/',
            sender: 'Alice <notifications@example.com>',
          },
        },
      }),
      select: { id: true },
    });
  });

  it('keeps historical payloads during the compatibility-reader rollout', async () => {
    const compatibilityRepository = new PrismaEmailOutboxRepository(
      client as never,
      { ...legacyDeliveryConfig, metadataWritesEnabled: false }
    );

    await compatibilityRepository.createForNotification({
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: { workItemId: 'work-item-1' },
    });

    expect(outboxUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          idempotency_key: `work_item_assignment:${notificationId}`,
          payload: {
            workItemId: 'work-item-1',
            recipientName: 'Taylor',
          },
        }),
      })
    );
  });

  it.each([undefined, '', 'not-an-address', 'Alice <bad>'])(
    'defers metadata-backed row creation for an invalid sender (%s)',
    async (sender) => {
      const unconfiguredRepository = new PrismaEmailOutboxRepository(
        client as never,
        { ...legacyDeliveryConfig, sender }
      );

      await expect(
        unconfiguredRepository.createForNotification({
          notificationId,
          template: EmailTemplate.work_item_assignment,
          payload: { workItemId: 'work-item-1' },
        })
      ).resolves.toBeNull();
      expect(outboxUpsert).not.toHaveBeenCalled();

      await expect(
        repository.createForNotification({
          notificationId,
          template: EmailTemplate.work_item_assignment,
          payload: { workItemId: 'work-item-1' },
        })
      ).resolves.toEqual({ id: 'outbox-1' });
    }
  );

  it('selects hosted delivery only for newly inserted rows', async () => {
    const hostedRepository = new PrismaEmailOutboxRepository(client as never, {
      ...legacyDeliveryConfig,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted,
      sender: 'Changed <changed@example.com>',
    });

    await hostedRepository.createForNotification({
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: { workItemId: 'work-item-1' },
    });

    expect(outboxUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {},
        create: expect.objectContaining({
          idempotency_key: `work-item-assignment:${notificationId}`,
          payload: expect.objectContaining({
            _delivery: expect.objectContaining({
              profile: 'resend_hosted_v1',
            }),
          }),
        }),
      })
    );
  });

  it('persists the complete hosted V2 request contract at enqueue time', async () => {
    const v2Repository = new PrismaEmailOutboxRepository(client as never, {
      ...legacyDeliveryConfig,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2,
    });

    await v2Repository.createForNotification({
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: {
        actorName: 'Alex & José',
        workItemId: 'work/item id',
        workItemTitle: 'Use List<T>',
      },
    });

    expect(outboxUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {},
        create: expect.objectContaining({
          idempotency_key: `work-item-assignment-v2:${notificationId}`,
          payload: expect.objectContaining({
            _delivery: {
              version: 2,
              profile: 'resend_hosted_v2',
              frontendUrl: 'https://alice.example/',
              sender: 'Alice <notifications@example.com>',
              templateAlias: 'work-item-assignment-v2',
              templateVariables: {
                RECIPIENT_NAME: 'Taylor',
                RECIPIENT_NAME_HTML: 'Taylor',
                WORK_ITEM_TITLE: 'Use List<T>',
                WORK_ITEM_TITLE_HTML: 'Use List&lt;T&gt;',
                ACTOR_NAME: 'Alex & José',
                ACTOR_NAME_HTML: 'Alex &amp; José',
                ACTION_URL: 'https://alice.example/work-items/work%2Fitem%20id',
                ACTION_URL_HTML:
                  'https://alice.example/work-items/work%2Fitem%20id',
              },
            },
          }),
        }),
      })
    );
  });

  it('reconciles the same event to an identical V2 request contract', async () => {
    const v2Repository = new PrismaEmailOutboxRepository(client as never, {
      ...legacyDeliveryConfig,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2,
    });
    const input = {
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: {
        actorName: 'Alex',
        workItemId: 'work-item-1',
        workItemTitle: 'Use List<T>',
      },
    } as const;

    await v2Repository.createForNotification(input);
    await v2Repository.createForNotification(input);

    const firstCreate = outboxUpsert.mock.calls[0]![0].create;
    const secondCreate = outboxUpsert.mock.calls[1]![0].create;
    expect(secondCreate).toEqual(firstCreate);
    expect(outboxUpsert.mock.calls).toHaveLength(2);
    expect(
      outboxUpsert.mock.calls.every(
        ([upsert]) => Object.keys(upsert.update).length === 0
      )
    ).toBe(true);
  });

  it('does not overwrite the first profile during concurrent upserts', async () => {
    let persistedCreate: Record<string, unknown> | undefined;
    outboxUpsert.mockImplementation(
      async (input: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        persistedCreate ??= structuredClone(input.create);
        Object.assign(persistedCreate, input.update);
        return { id: 'outbox-1' };
      }
    );
    const hostedRepository = new PrismaEmailOutboxRepository(client as never, {
      ...legacyDeliveryConfig,
      profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted,
      sender: 'Changed <changed@example.com>',
    });

    await Promise.all([
      repository.createForNotification({
        notificationId,
        template: EmailTemplate.work_item_assignment,
        payload: { workItemId: 'work-item-1' },
      }),
      hostedRepository.createForNotification({
        notificationId,
        template: EmailTemplate.work_item_assignment,
        payload: { workItemId: 'work-item-1' },
      }),
    ]);

    const firstProfile = (
      (outboxUpsert.mock.calls[0]![0].create.payload as Record<string, unknown>)
        ._delivery as Record<string, unknown>
    ).profile;
    const firstSender = (
      (outboxUpsert.mock.calls[0]![0].create.payload as Record<string, unknown>)
        ._delivery as Record<string, unknown>
    ).sender;
    expect(
      (
        (persistedCreate!.payload as Record<string, unknown>)
          ._delivery as Record<string, unknown>
      ).profile
    ).toBe(firstProfile);
    expect(
      (
        (persistedCreate!.payload as Record<string, unknown>)
          ._delivery as Record<string, unknown>
      ).sender
    ).toBe(firstSender);
    expect(outboxUpsert.mock.calls).toHaveLength(2);
    expect(
      outboxUpsert.mock.calls.every(
        ([input]) => Object.keys(input.update).length === 0
      )
    ).toBe(true);
  });

  it('preserves versioned metadata after rolling writers back to historical payloads', async () => {
    let persistedCreate: Record<string, unknown> | undefined;
    outboxUpsert.mockImplementation(
      async (input: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        persistedCreate ??= structuredClone(input.create);
        Object.assign(persistedCreate, input.update);
        return { id: 'outbox-1' };
      }
    );
    const rollbackRepository = new PrismaEmailOutboxRepository(
      client as never,
      { ...legacyDeliveryConfig, metadataWritesEnabled: false }
    );
    const input = {
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: { workItemId: 'work-item-1' },
    } as const;

    await repository.createForNotification(input);
    await rollbackRepository.createForNotification(input);

    expect(persistedCreate!.payload).toMatchObject({
      _delivery: {
        version: 1,
        profile: NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy,
        sender: legacyDeliveryConfig.sender,
      },
    });
    expect(
      outboxUpsert.mock.calls.every(
        ([upsert]) => Object.keys(upsert.update).length === 0
      )
    ).toBe(true);
  });

  it('skips disabled preferences and rejects mismatched templates', async () => {
    userFindFirst.mockResolvedValueOnce({
      id: 'user-1',
      email: 'member@example.com',
      name: 'Taylor',
      notification_email_preference: {
        email_enabled: false,
        work_item_assignment_enabled: true,
        work_item_reassignment_enabled: true,
        work_item_status_change_enabled: true,
        weekly_reports_enabled: true,
      },
    });

    await expect(
      repository.createForNotification({
        notificationId,
        template: EmailTemplate.work_item_assignment,
        payload: { workItemId: 'work-item-1' },
      })
    ).resolves.toEqual({ id: 'outbox-1' });
    expect(outboxUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: EmailOutboxStatus.cancelled,
          last_error_code: 'email_preference_disabled',
        }),
      })
    );

    await expect(
      repository.createForNotification({
        notificationId,
        template: EmailTemplate.work_item_status_change,
        payload: {},
      })
    ).rejects.toThrow('Email template does not match notification type.');
  });

  it('rechecks preferences and the recipient address before delivery', async () => {
    userFindFirst.mockResolvedValueOnce({
      email: 'changed@example.com',
      notification_email_preference: null,
    });

    await expect(
      repository.shouldDeliver({
        id: 'outbox-1',
        notificationId,
        userId: 'user-1',
        recipientEmail: 'member@example.com',
        template: EmailTemplate.work_item_assignment,
        payload: {},
        idempotencyKey: `work_item_assignment:${notificationId}`,
        attemptCount: 0,
        maxAttempts: 8,
      })
    ).resolves.toBe(false);
  });

  it('rechecks current project eligibility before delivery', async () => {
    userFindFirst.mockResolvedValueOnce(null);

    await expect(
      repository.shouldDeliver({
        id: 'outbox-1',
        notificationId,
        userId: 'user-1',
        recipientEmail: 'member@example.com',
        template: EmailTemplate.work_item_assignment,
        payload: {},
        idempotencyKey: `work_item_assignment:${notificationId}`,
        attemptCount: 0,
        maxAttempts: 8,
      })
    ).resolves.toBe(false);

    expect(userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          active: true,
          OR: expect.any(Array),
        }),
      })
    );
  });

  it('rechecks weekly subscription, manager access, and preferences', async () => {
    notificationFindUnique.mockResolvedValueOnce({
      user_id: 'user-1',
      type: NotificationType.weekly_project_report,
      related_item_id: 'project-1',
    });
    userFindFirst.mockResolvedValueOnce({
      email: 'member@example.com',
      notification_email_preference: {
        email_enabled: true,
        work_item_assignment_enabled: true,
        work_item_reassignment_enabled: true,
        work_item_status_change_enabled: true,
        weekly_reports_enabled: true,
      },
    });

    await expect(
      repository.shouldDeliver({
        id: 'outbox-1',
        notificationId,
        userId: 'user-1',
        recipientEmail: 'member@example.com',
        template: EmailTemplate.weekly_project_report,
        payload: { projectId: 'project-1' },
        idempotencyKey: `weekly-project-report:${notificationId}`,
        attemptCount: 0,
        maxAttempts: 8,
      })
    ).resolves.toBe(true);

    expect(userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          weekly_report_subscriptions: {
            some: { project_id: 'project-1', enabled: true },
          },
          OR: expect.any(Array),
        }),
      })
    );
  });

  it('cancels delivery when the weekly report project is archived or deleted', async () => {
    notificationFindUnique.mockResolvedValueOnce({
      user_id: 'user-1',
      type: NotificationType.weekly_project_report,
      related_item_id: 'project-1',
    });
    userFindFirst.mockResolvedValueOnce(null);

    await expect(
      repository.shouldDeliver({
        id: 'outbox-1',
        notificationId,
        userId: 'user-1',
        recipientEmail: 'member@example.com',
        template: EmailTemplate.weekly_project_report,
        payload: { projectId: 'project-1' },
        idempotencyKey: `weekly-project-report:${notificationId}`,
        attemptCount: 0,
        maxAttempts: 8,
      })
    ).resolves.toBe(false);
    expect(userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({
              owned_projects: {
                some: expect.objectContaining({
                  status: 'active',
                  deleted_at: null,
                }),
              },
            }),
          ]),
        }),
      })
    );
  });

  it('records revoked project authorization as a terminal cancellation', async () => {
    userFindFirst
      .mockResolvedValueOnce({
        id: 'user-1',
        email: 'member@example.com',
        name: 'Taylor',
        notification_email_preference: null,
      })
      .mockResolvedValueOnce(null);

    await repository.createForNotification({
      notificationId,
      template: EmailTemplate.work_item_assignment,
      payload: { workItemId: 'work-item-1' },
    });

    expect(outboxUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: EmailOutboxStatus.cancelled,
          last_error_code: 'recipient_not_authorized',
        }),
      })
    );
  });

  it('atomically claims due and expired rows with SKIP LOCKED', async () => {
    const now = new Date('2026-11-11T10:00:00.000Z');
    queryRaw.mockResolvedValue([
      {
        id: 'outbox-1',
        notification_id: notificationId,
        user_id: 'user-1',
        recipient_email: 'member@example.com',
        template: EmailTemplate.work_item_assignment,
        payload: { workItemId: 'work-item-1' },
        idempotency_key: `work_item_assignment:${notificationId}`,
        attempt_count: 1,
        max_attempts: 8,
      },
    ]);

    const claimed = await repository.claimBatch({
      workerId: 'worker-a',
      limit: 25,
      now,
      leaseUntil: new Date('2026-11-11T10:01:00.000Z'),
    });

    const sql = queryRaw.mock.calls[0]![0] as { strings: readonly string[] };
    expect(sql.strings.join('?')).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql.strings.join('?')).toContain('locked_until <');
    expect(claimed[0]).toMatchObject({
      id: 'outbox-1',
      notificationId,
      recipientEmail: 'member@example.com',
      attemptCount: 1,
    });
  });

  it('finds a bounded, ordered set outside the rollout grace window', async () => {
    queryRaw.mockResolvedValue([]);
    await repository.findMissingNotificationEmailEvents({
      now: new Date('2026-11-12T01:00:00.000Z'),
      limit: 500,
    });
    const sql = queryRaw.mock.calls[0]![0] as { strings: readonly string[] };
    const statement = sql.strings.join('?');
    expect(statement).toContain('LEFT JOIN email_outbox');
    expect(statement).toContain('event.created_at >=');
    expect(statement).toContain('event.created_at <=');
    expect(statement).toContain(
      'ORDER BY event.created_at ASC, event.notification_id ASC'
    );
    expect(statement).toContain('LIMIT');
  });

  it('renews and transitions only rows owned by the worker', async () => {
    const now = new Date('2026-11-11T10:00:00.000Z');
    await repository.renewLease({
      id: 'outbox-1',
      workerId: 'worker-a',
      now,
      leaseUntil: new Date('2026-11-11T10:01:00.000Z'),
    });
    expect(outboxUpdateMany).toHaveBeenLastCalledWith({
      where: {
        id: 'outbox-1',
        status: EmailOutboxStatus.processing,
        locked_by: 'worker-a',
        locked_until: { gt: now },
      },
      data: { locked_until: new Date('2026-11-11T10:01:00.000Z') },
    });

    await repository.markRetry({
      id: 'outbox-1',
      workerId: 'worker-a',
      attemptCount: 2,
      nextAttemptAt: new Date('2026-11-11T10:05:00.000Z'),
      errorCode: 'timeout',
      errorMessage: 'timed out',
    });
    expect(outboxUpdateMany).toHaveBeenLastCalledWith({
      where: {
        id: 'outbox-1',
        status: EmailOutboxStatus.processing,
        locked_by: 'worker-a',
      },
      data: expect.objectContaining({
        status: EmailOutboxStatus.retry,
        attempt_count: 2,
        locked_by: null,
        locked_until: null,
      }),
    });
  });

  it('reports lost ownership when no row is updated', async () => {
    outboxUpdateMany.mockResolvedValue({ count: 0 });
    await expect(
      repository.markSent({
        id: 'outbox-1',
        workerId: 'old-worker',
        sentAt: new Date(),
      })
    ).resolves.toBe(false);
  });
});
