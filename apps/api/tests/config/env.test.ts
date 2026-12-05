vi.hoisted(() => {
  process.env.GITHUB_ACTIONS = 'true';
});

import { describe, expect, it, vi } from 'vitest';
import { serverSchema } from '../../src/config/env';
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
  });

  it('maps the flag to the profile used only when a row is inserted', () => {
    expect(selectNotificationEmailDeliveryProfile(false)).toBe(
      NOTIFICATION_EMAIL_DELIVERY_PROFILES.legacy
    );
    expect(selectNotificationEmailDeliveryProfile(true)).toBe(
      NOTIFICATION_EMAIL_DELIVERY_PROFILES.hosted
    );
  });
});
