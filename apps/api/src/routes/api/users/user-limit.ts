import { RecordStatusEnum, type UserLimitStatus } from '@repo/types';
import { env } from '../../../config/env';
import { prisma } from '../../../lib/prisma';

/**
 * Active kill-switch users whose record is not archived or deleted.
 * Pending invites count: they already occupy a seat.
 */
export async function countBillableUsers(): Promise<number> {
  return prisma.users.count({
    where: {
      active: true,
      status: RecordStatusEnum.active,
    },
  });
}

export async function getUserLimitStatus(): Promise<UserLimitStatus> {
  const enabled = env.USER_LIMIT_ENABLED === 'true';
  const limit = env.USER_LIMIT;

  if (!enabled) {
    return { enabled: false, limit, used: 0 };
  }

  const used = await countBillableUsers();
  return { enabled: true, limit, used };
}

export function isUserLimitReached(status: UserLimitStatus): boolean {
  return status.enabled && status.used >= status.limit;
}
