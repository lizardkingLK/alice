import { EmailTemplate } from '@repo/types/prisma';
import { z } from 'zod';
import type { EmailMessage } from '../../../lib/email/email-transport';
import { PermanentEmailPayloadError } from '../../../lib/email/email-delivery-policy';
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
import {
  buildHostedNotificationEmail,
  validateHostedNotificationTemplateContractV2,
} from './hosted-notification-email-templates';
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
  if (!Object.values(EmailTemplate).includes(item.template as EmailTemplate)) {
    throw new PermanentEmailPayloadError(
      'unsupported_notification_template',
      `Unsupported notification email template: ${item.template}`
    );
  }
  const parsedStored = storedPayloadSchema.safeParse(item.payload);
  if (!parsedStored.success) {
    throw new PermanentEmailPayloadError(
      'invalid_notification_payload',
      'Notification email payload is invalid.'
    );
  }
  const stored = parsedStored.data;
  const { recipientName, _delivery: rawDelivery, ...eventPayload } = stored;
  const delivery = Object.hasOwn(stored, '_delivery')
    ? parseNotificationEmailDeliveryMetadata(rawDelivery)
    : null;
  const parsedEvent = {
    version: 1,
    template: item.template,
    payload: eventPayload,
  };
  let event: NotificationEmailEvent;
  try {
    event = parseNotificationEmailEvent(parsedEvent);
  } catch {
    throw new PermanentEmailPayloadError(
      'invalid_notification_payload',
      'Notification email payload is invalid.'
    );
  }
  return { recipientName, event, delivery };
}

function buildPersistedHostedV2Message(
  item: ClaimedEmailOutboxItem,
  delivery: Extract<NotificationEmailDeliveryMetadata, { version: 2 }>
): EmailMessage {
  try {
    validateHostedNotificationTemplateContractV2(
      item.template as EmailTemplate,
      delivery
    );
  } catch {
    throw new PermanentEmailPayloadError(
      'invalid_hosted_template_variables',
      'Hosted V2 template contract is invalid.'
    );
  }
  return {
    kind: 'resend-template',
    to: item.recipientEmail,
    templateAlias: delivery.templateAlias,
    templateVariables: delivery.templateVariables,
    idempotencyKey: item.idempotencyKey,
  };
}

export class StoredEventOutboxEmailFactory implements OutboxEmailFactory {
  constructor(private readonly frontendUrl: string) {}

  build(item: ClaimedEmailOutboxItem): EmailMessage {
    if (!item.notificationId) {
      throw new PermanentEmailPayloadError(
        'invalid_notification_reference',
        'Notification email snapshot has no notification id.'
      );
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
      stored.delivery?.profile === NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2
    ) {
      return this.withPersistedDelivery(
        buildPersistedHostedV2Message(item, stored.delivery),
        item,
        stored.delivery
      );
    }

    if (
      stored.delivery?.profile === NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted
    ) {
      try {
        return this.withPersistedDelivery(
          buildHostedNotificationEmail({ ...common, event: stored.event }),
          item,
          stored.delivery
        );
      } catch (error) {
        if (error instanceof PermanentEmailPayloadError) throw error;
        throw new PermanentEmailPayloadError(
          'invalid_hosted_template_variables',
          'Hosted notification template variables are invalid.'
        );
      }
    }

    let message: EmailMessage;
    try {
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
      }
    } catch (error) {
      if (error instanceof PermanentEmailPayloadError) throw error;
      if (stored.delivery) {
        throw new PermanentEmailPayloadError(
          'invalid_notification_payload',
          'Notification email payload cannot be rendered.'
        );
      }
      throw error;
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
      item.notificationId!,
      delivery.profile
    );
    if (item.idempotencyKey !== expectedKey) {
      throw new PermanentEmailPayloadError(
        'invalid_provider_idempotency_key',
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
