import { EmailTemplate, type Prisma } from '@repo/types/prisma';
import { z } from 'zod';
import { buildValidatedFrontendUrl } from '../../../lib/email/email-content';
import {
  buildEmailIdempotencyKey,
  PermanentEmailPayloadError,
} from '../../../lib/email/email-delivery-policy';
import { HOSTED_NOTIFICATION_TEMPLATE_ALIASES } from './hosted-notification-email-templates';

export const NOTIFICATION_EMAIL_DELIVERY_PROFILES = {
  legacy: 'legacy_html_v1',
  hosted: 'resend_hosted_v1',
} as const;

export type NotificationEmailDeliveryProfile =
  (typeof NOTIFICATION_EMAIL_DELIVERY_PROFILES)[keyof typeof NOTIFICATION_EMAIL_DELIVERY_PROFILES];

const notificationEmailDeliveryMetadataSchema = z
  .object({
    version: z.literal(1),
    profile: z.enum(NOTIFICATION_EMAIL_DELIVERY_PROFILES),
    frontendUrl: z.string().min(1),
    sender: z.string().min(1),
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
  readonly sender: string;
}): NotificationEmailDeliveryMetadata & Prisma.JsonObject {
  const normalizedSender = normalizeNotificationEmailSender(input.sender);
  if (!normalizedSender) {
    throw new Error('Notification email sender is invalid.');
  }
  return notificationEmailDeliveryMetadataSchema.parse({
    version: 1,
    profile: input.profile,
    frontendUrl: buildValidatedFrontendUrl(input.frontendUrl, []),
    sender: normalizedSender,
  });
}

export function normalizeNotificationEmailSender(
  value: string | undefined
): string | null {
  const normalized = value?.trim();
  if (!normalized || /[\r\n]/.test(normalized)) return null;

  const displayAddress = /^[^<>]+<([^<>\s]+)>$/.exec(normalized);
  const address = displayAddress?.[1] ?? normalized;
  if (
    (normalized.includes('<') || normalized.includes('>')) &&
    !displayAddress
  ) {
    return null;
  }
  return z.email().safeParse(address).success ? normalized : null;
}

export function parseNotificationEmailDeliveryMetadata(
  value: unknown
): NotificationEmailDeliveryMetadata {
  const parsed = notificationEmailDeliveryMetadataSchema.safeParse(value);
  if (!parsed.success) {
    throw new PermanentEmailPayloadError(
      'invalid_delivery_metadata',
      'Notification email delivery metadata is invalid.'
    );
  }
  try {
    buildValidatedFrontendUrl(parsed.data.frontendUrl, []);
    const sender = normalizeNotificationEmailSender(parsed.data.sender);
    if (!sender) throw new Error('Delivery metadata sender is invalid.');
  } catch {
    throw new PermanentEmailPayloadError(
      'invalid_delivery_metadata',
      'Notification email delivery metadata is invalid.'
    );
  }
  return parsed.data;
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
