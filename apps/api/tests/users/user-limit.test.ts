import { beforeEach, describe, expect, it, vi } from 'vitest';

const { envState, countMock } = vi.hoisted(() => ({
  envState: {
    USER_LIMIT_ENABLED: 'false' as 'true' | 'false',
    USER_LIMIT: 10,
  },
  countMock: vi.fn(),
}));

vi.mock('../../src/config/env', () => ({
  env: envState,
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    users: {
      count: countMock,
    },
  },
}));

import {
  getUserLimitStatus,
  isUserLimitReached,
} from '../../src/routes/api/users/user-limit';

describe('getUserLimitStatus', () => {
  beforeEach(() => {
    envState.USER_LIMIT_ENABLED = 'false';
    envState.USER_LIMIT = 10;
    countMock.mockReset();
  });

  it('skips the user count when the toggle is off', async () => {
    const status = await getUserLimitStatus();

    expect(status).toEqual({ enabled: false, limit: 10, used: 0 });
    expect(countMock).not.toHaveBeenCalled();
  });

  it('counts active users when the toggle is on', async () => {
    envState.USER_LIMIT_ENABLED = 'true';
    countMock.mockResolvedValue(8);

    const status = await getUserLimitStatus();

    expect(status).toEqual({ enabled: true, limit: 10, used: 8 });
    expect(countMock).toHaveBeenCalledWith({
      where: { active: true, status: 'active' },
    });
  });
});

describe('isUserLimitReached', () => {
  it('stays open when the toggle is off even if usage is at the cap', () => {
    expect(isUserLimitReached({ enabled: false, limit: 10, used: 10 })).toBe(
      false
    );
  });

  it('blocks when enabled usage is at the cap', () => {
    expect(isUserLimitReached({ enabled: true, limit: 10, used: 10 })).toBe(
      true
    );
  });

  it('allows another user when enabled usage is under the cap', () => {
    expect(isUserLimitReached({ enabled: true, limit: 10, used: 9 })).toBe(
      false
    );
  });
});
