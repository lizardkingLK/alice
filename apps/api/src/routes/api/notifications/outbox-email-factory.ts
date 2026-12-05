import { EmailTemplate } from '@repo/types/prisma';
import { z } from 'zod';
import type { EmailMessage } from '../../../lib/email/email-transport';
import type {
  ClaimedEmailOutboxItem,
  OutboxEmailFactory,
} from './email-outbox-processor';
import {
  buildWorkItemAssignmentEmail,
  buildWorkItemReassignmentEmail,
  buildWorkItemStatusChangeEmail,
  buildWeeklyProjectReportEmail,
} from './work-item-email-templates';
import { buildHostedNotificationEmail } from './hosted-notification-email-templates';
import {
  buildNotificationProviderIdempotencyKey,
  NOTIFICATION_EMAIL_DELIVERY_PROFILES,
  parseNotificationEmailDeliveryMetadata,
  type NotificationEmailDeliveryMetadata,
} from './notification-email-delivery';
import {
  parseNotificationEmailEvent,
  type NotificationEmailEvent,
} from './notification-email-events';

const storedPayloadSchema = z
  .object({
    recipientName: z.string(),
    _delivery: z.unknown().optional(),
  })
  .loose();

type ParsedStoredPayload = {
  readonly recipientName: string;
  readonly event: NotificationEmailEvent;
  readonly delivery: NotificationEmailDeliveryMetadata | null;
};

function parseStoredPayload(item: ClaimedEmailOutboxItem): ParsedStoredPayload {
  const stored = storedPayloadSchema.parse(item.payload);
  const { recipientName, _delivery: rawDelivery, ...eventPayload } = stored;
  const delivery = Object.hasOwn(stored, '_delivery')
    ? parseNotificationEmailDeliveryMetadata(rawDelivery)
    : null;
  const event = parseNotificationEmailEvent({
    version: 1,
    template: item.template,
    payload: eventPayload,
  });
  return { recipientName, event, delivery };
}

export class StoredEventOutboxEmailFactory implements OutboxEmailFactory {
  constructor(private readonly frontendUrl: string) {}

  build(item: ClaimedEmailOutboxItem): EmailMessage {
    if (!item.notificationId) {
      throw new Error('Notification email snapshot has no notification id.');
    }
    const stored = parseStoredPayload(item);
    const frontendUrl = stored.delivery?.frontendUrl ?? this.frontendUrl;
    const common = {
      recipientEmail: item.recipientEmail,
      recipientName: stored.recipientName,
      frontendUrl,
      notificationId: item.notificationId,
    };

    if (
      stored.delivery?.profile === NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted
    ) {
      return this.withPersistedDelivery(
        buildHostedNotificationEmail({ ...common, event: stored.event }),
        item,
        stored.delivery
      );
    }

    let message: EmailMessage;
    switch (stored.event.template) {
      case EmailTemplate.work_item_assignment:
        message = buildWorkItemAssignmentEmail({
          ...common,
          ...stored.event.payload,
        });
        break;
      case EmailTemplate.work_item_reassignment:
        message = buildWorkItemReassignmentEmail({
          ...common,
          ...stored.event.payload,
        });
        break;
      case EmailTemplate.work_item_status_change:
        message = buildWorkItemStatusChangeEmail({
          ...common,
          ...stored.event.payload,
        });
        break;
      case EmailTemplate.weekly_project_report: {
        message = buildWeeklyProjectReportEmail({
          ...common,
          ...stored.event.payload,
          completedCount: stored.event.payload.completedThisWeekCount,
        });
        break;
      }
      default:
        throw new Error(
          `Unsupported notification email template: ${item.template}`
        );
    }

    return stored.delivery
      ? this.withPersistedDelivery(message, item, stored.delivery)
      : message;
  }

  private withPersistedDelivery(
    message: EmailMessage,
    item: ClaimedEmailOutboxItem,
    delivery: NotificationEmailDeliveryMetadata
  ): EmailMessage {
    const expectedKey = buildNotificationProviderIdempotencyKey(
      item.template as EmailTemplate,
      item.notificationId!
    );
    if (item.idempotencyKey !== expectedKey) {
      throw new Error(
        'Notification email provider idempotency key is invalid.'
      );
    }
    return {
      ...message,
      from: delivery.sender,
      idempotencyKey: item.idempotencyKey,
    };
  }
}
