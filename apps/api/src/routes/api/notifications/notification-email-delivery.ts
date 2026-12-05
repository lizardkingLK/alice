import { EmailTemplate, type Prisma } from '@repo/types/prisma';
import { z } from 'zod';
import { buildValidatedFrontendUrl } from '../../../lib/email/email-content';
import { buildEmailIdempotencyKey } from '../../../lib/email/email-delivery-policy';
import { HOSTED_NOTIFICATION_TEMPLATE_ALIASES } from './hosted-notification-email-templates';

export const NOTIFICATION_EMAIL_DELIVERY_PROFILES = {
  legacy: 'legacy_html_v1',
  hosted: 'resend_hosted_v1',
} as const;

export type NotificationEmailDeliveryProfile =
  (typeof NOTIFICATION_EMAIL_DELIVERY_PROFILES)[keyof typeof NOTIFICATION_EMAIL_DELIVERY_PROFILES];

const notificationEmailDeliveryMetadataSchema = z
  .object({
    profile: z.enum(NOTIFICATION_EMAIL_DELIVERY_PROFILES),
    frontendUrl: z.string().min(1),
    sender: z.string().nullable(),
  })
  .strict();

export type NotificationEmailDeliveryMetadata = z.infer<
  typeof notificationEmailDeliveryMetadataSchema
>;

export function selectNotificationEmailDeliveryProfile(
  hostedTemplatesEnabled: boolean
): NotificationEmailDeliveryProfile {
  return hostedTemplatesEnabled
    ? NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted
    : NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy;
}

export function createNotificationEmailDeliveryMetadata(input: {
  readonly profile: NotificationEmailDeliveryProfile;
  readonly frontendUrl: string;
  readonly sender?: string;
}): NotificationEmailDeliveryMetadata & Prisma.JsonObject {
  const normalizedSender = input.sender?.trim();
  return notificationEmailDeliveryMetadataSchema.parse({
    profile: input.profile,
    frontendUrl: buildValidatedFrontendUrl(input.frontendUrl, []),
    sender:
      normalizedSender && !/[\r\n]/.test(normalizedSender)
        ? normalizedSender
        : null,
  });
}

export function parseNotificationEmailDeliveryMetadata(
  value: unknown
): NotificationEmailDeliveryMetadata {
  return notificationEmailDeliveryMetadataSchema.parse(value);
}

export function buildNotificationProviderIdempotencyKey(
  template: EmailTemplate,
  notificationId: string
): string {
  return buildEmailIdempotencyKey(
    HOSTED_NOTIFICATION_TEMPLATE_ALIASES[template],
    notificationId
  );
}
