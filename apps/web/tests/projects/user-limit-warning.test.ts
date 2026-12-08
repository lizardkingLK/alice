import { describe, expect, it } from 'vitest';
import { userLimitWarning } from '@/app/projects/_helpers/user-limit-warning';

describe('userLimitWarning', () => {
  it('hides the notice when the toggle is off', () => {
    expect(
      userLimitWarning({ enabled: false, limit: 10, used: 10 })
    ).toBeNull();
  });

  it('hides the notice when the workspace still has room', () => {
    expect(userLimitWarning({ enabled: true, limit: 10, used: 7 })).toBeNull();
  });

  it('warns when two seats or fewer remain', () => {
    expect(userLimitWarning({ enabled: true, limit: 10, used: 8 })).toEqual({
      tone: 'near',
      message: '8 of 10 users used.',
    });
  });

  it('warns that invites are blocked at the cap', () => {
    expect(userLimitWarning({ enabled: true, limit: 10, used: 10 })).toEqual({
      tone: 'at-cap',
      message:
        "10 of 10 users used. New people can't be invited until the limit is raised.",
    });
  });
});
