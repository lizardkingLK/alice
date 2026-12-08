import type { UserLimitStatus } from '@repo/types';

export type UserLimitWarning = {
  readonly tone: 'near' | 'at-cap';
  readonly message: string;
};

/** Seats remaining at or below this count counts as close to the cap. */
const NEAR_SEATS = 2;

export function userLimitWarning(
  status: UserLimitStatus | null | undefined
): UserLimitWarning | null {
  if (!status?.enabled) {
    return null;
  }

  if (status.used >= status.limit) {
    return {
      tone: 'at-cap',
      message: `${status.used} of ${status.limit} users used. New people can't be invited until the limit is raised.`,
    };
  }

  if (status.limit - status.used <= NEAR_SEATS) {
    return {
      tone: 'near',
      message: `${status.used} of ${status.limit} users used.`,
    };
  }

  return null;
}
