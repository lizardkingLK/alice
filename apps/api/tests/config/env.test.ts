vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
});

import { describe, expect, it, vi } from 'vitest';
import {
  notificationEmailRolloutSchema,
  serverSchema,
} from '../../src/config/env';
import {
  NOTIFICATION_EMAIL_DELIVERY_PROFILES,
  selectNotificationEmailDeliveryProfile,
} from '../../src/routes/api/notifications/notification-email-delivery';

describe('API environment configuration', () => {
  it('defaults hosted notification templates to disabled', () => {
    expect(
      serverSchema.shape.RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED.parse(
        undefined
      )
    ).toBe('false');
    expect(
      serverSchema.shape.NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED.parse(
        undefined
      )
    ).toBe('false');
  });

  it('requires the metadata writer rollout before hosted delivery', () => {
    expect(
      notificationEmailRolloutSchema.safeParse({
        RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: 'true',
        NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: 'false',
      }).success
    ).toBe(false);
    expect(
      notificationEmailRolloutSchema.safeParse({
        RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED: 'false',
        NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED: 'true',
      }).success
    ).toBe(true);
  });

  it('maps the flag to the profile used only when a row is inserted', () => {
    expect(selectNotificationEmailDeliveryProfile(false)).toBe(
      NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy
    );
    expect(selectNotificationEmailDeliveryProfile(true)).toBe(
      NOTIFICATION_EMAIL_DELIVERY_PROFILES.hostedV2
    );
  });
});
