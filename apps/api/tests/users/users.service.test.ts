import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '@repo/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  UsersService,
  UsersServiceError,
} from '../../src/routes/api/users/users.service';
import type { UsersRepository } from '../../src/routes/api/users/users.repository';

const {
  findByIdMock,
  findByEmailMock,
  createMock,
  deactivateGuardedMock,
  updateMock,
  updateUserByIdMock,
  inviteUserByEmailMock,
  selectSingleMock,
  countOtherActiveAdminsMock,
  getUserLimitStatusMock,
} = vi.hoisted(() => ({
  findByIdMock: vi.fn(),
  findByEmailMock: vi.fn(),
  createMock: vi.fn(),
  deactivateGuardedMock: vi.fn(),
  updateMock: vi.fn(),
  updateUserByIdMock: vi.fn(),
  inviteUserByEmailMock: vi.fn(),
  selectSingleMock: vi.fn(),
  countOtherActiveAdminsMock: vi.fn(),
  getUserLimitStatusMock: vi.fn(),
}));

vi.mock('../../src/routes/api/users/user-limit', () => ({
  getUserLimitStatus: getUserLimitStatusMock,
  isUserLimitReached: (status: {
    enabled: boolean;
    used: number;
    limit: number;
  }) => status.enabled && status.used >= status.limit,
}));

const usersRepository = {
  findById: findByIdMock,
  findByEmail: findByEmailMock,
  create: createMock,
  deactivateGuarded: deactivateGuardedMock,
  update: updateMock,
  countOtherActiveAdmins: countOtherActiveAdminsMock,
} as unknown as UsersRepository;

const mockDb = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: selectSingleMock,
      })),
    })),
  })),
  auth: {
    admin: {
      updateUserById: updateUserByIdMock,
      inviteUserByEmail: inviteUserByEmailMock,
    },
  },
} as unknown as SupabaseClient<Database>;

const baseUser = {
  id: 'user-1',
  name: 'Pat',
  email: 'pat@example.com',
  role: 'member' as const,
  active: true,
  membership_status: 'active' as const,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('UsersService.deactivateUser / toggleUserActive', () => {
  const service = new UsersService(usersRepository, mockDb);

  beforeEach(() => {
    vi.clearAllMocks();
    updateUserByIdMock.mockResolvedValue({ error: null });
    selectSingleMock.mockResolvedValue({
      data: { role: 'admin' },
      error: null,
    });
  });

  it('deactivates another user as admin via toggle', async () => {
    findByIdMock.mockResolvedValue(baseUser);
    deactivateGuardedMock.mockResolvedValue({ ...baseUser, active: false });

    const result = await service.toggleUserActive(
      'admin-1',
      'user-1',
      false,
      baseUser.updated_at
    );

    expect(result.active).toBe(false);
    expect(deactivateGuardedMock).toHaveBeenCalledWith(
      'user-1',
      'admin-1',
      baseUser.updated_at
    );
    expect(updateUserByIdMock).toHaveBeenCalledWith('user-1', {
      ban_duration: '87600h',
    });
  });

  it('allows self-deactivate via the same toggle route', async () => {
    findByIdMock.mockResolvedValue(baseUser);
    deactivateGuardedMock.mockResolvedValue({ ...baseUser, active: false });

    await service.toggleUserActive(
      'user-1',
      'user-1',
      false,
      baseUser.updated_at
    );

    expect(deactivateGuardedMock).toHaveBeenCalled();
    expect(updateUserByIdMock).toHaveBeenCalledWith('user-1', {
      ban_duration: '87600h',
    });
  });

  it('rejects deactivating the last active admin', async () => {
    findByIdMock.mockResolvedValue({
      ...baseUser,
      id: 'admin-1',
      role: 'admin',
    });
    deactivateGuardedMock.mockRejectedValue(
      new Error('Cannot deactivate the last active admin.')
    );

    await expect(
      service.toggleUserActive('admin-1', 'admin-1', false, baseUser.updated_at)
    ).rejects.toThrow('Cannot deactivate the last active admin.');

    expect(updateMock).not.toHaveBeenCalled();
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it('rejects deactivating another account as a self actor', async () => {
    await expect(
      service.deactivateUser('user-1', { type: 'self', actorId: 'user-2' })
    ).rejects.toThrow('You can only deactivate your own account.');

    expect(findByIdMock).not.toHaveBeenCalled();
    expect(deactivateGuardedMock).not.toHaveBeenCalled();
  });

  it('rejects non-admin deactivating another user', async () => {
    selectSingleMock.mockResolvedValue({
      data: { role: 'member' },
      error: null,
    });

    await expect(
      service.deactivateUser('user-1', { type: 'admin', actorId: 'member-1' })
    ).rejects.toThrow('Only administrators can perform this action.');

    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it('rejects when target user is missing', async () => {
    findByIdMock.mockResolvedValue(null);

    await expect(
      service.deactivateUser('missing', {
        type: 'self',
        actorId: 'missing',
      })
    ).rejects.toThrow('User not found.');
  });

  it('propagates Auth ban failures after deactivate', async () => {
    findByIdMock.mockResolvedValue(baseUser);
    deactivateGuardedMock.mockResolvedValue({ ...baseUser, active: false });
    updateUserByIdMock.mockResolvedValue({
      error: { message: 'ban failed' },
    });

    await expect(
      service.toggleUserActive('admin-1', 'user-1', false, baseUser.updated_at)
    ).rejects.toThrow(/session revocation failed/i);
  });

  it('is idempotent when already inactive', async () => {
    findByIdMock.mockResolvedValue({ ...baseUser, active: false });

    const result = await service.deactivateUser('user-1', {
      type: 'self',
      actorId: 'user-1',
    });

    expect(result.active).toBe(false);
    expect(deactivateGuardedMock).not.toHaveBeenCalled();
    expect(updateUserByIdMock).toHaveBeenCalled();
  });

  it('reactivates a user and clears Auth ban', async () => {
    findByIdMock.mockResolvedValue({ ...baseUser, active: false });
    getUserLimitStatusMock.mockResolvedValue({
      enabled: false,
      limit: 10,
      used: 0,
    });
    updateMock.mockResolvedValue({ ...baseUser, active: true });
    const microsecondTimestamp = '2026-08-31T06:00:00.123456+00:00';

    const result = await service.toggleUserActive(
      'admin-1',
      'user-1',
      true,
      microsecondTimestamp
    );

    expect(result.active).toBe(true);
    expect(updateMock).toHaveBeenCalledWith(
      'user-1',
      { active: true },
      'admin-1',
      microsecondTimestamp
    );
    expect(updateUserByIdMock).toHaveBeenCalledWith('user-1', {
      ban_duration: 'none',
    });
  });

  it('rejects reactivating a user when the workspace is at its user limit', async () => {
    findByIdMock.mockResolvedValue({ ...baseUser, active: false });
    getUserLimitStatusMock.mockResolvedValue({
      enabled: true,
      limit: 10,
      used: 10,
    });

    await expect(
      service.toggleUserActive('admin-1', 'user-1', true, baseUser.updated_at)
    ).rejects.toBeInstanceOf(UsersServiceError);

    expect(updateMock).not.toHaveBeenCalled();
    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });
});

describe('UsersService.createUser seat limit', () => {
  const service = new UsersService(usersRepository, mockDb);

  beforeEach(() => {
    vi.clearAllMocks();
    selectSingleMock.mockResolvedValue({
      data: { role: 'admin' },
      error: null,
    });
    findByEmailMock.mockResolvedValue(null);
  });

  it('invites a user when the limit is off', async () => {
    getUserLimitStatusMock.mockResolvedValue({
      enabled: false,
      limit: 10,
      used: 10,
    });
    inviteUserByEmailMock.mockResolvedValue({
      data: { user: { id: 'invited-1' } },
      error: null,
    });
    createMock.mockResolvedValue({
      ...baseUser,
      id: 'invited-1',
      email: 'new@example.com',
    });

    const created = await service.createUser('admin-1', {
      name: 'New Person',
      email: 'new@example.com',
      role: 'member',
      redirectTo: 'http://localhost:3000/auth/callback',
    });

    expect(created.id).toBe('invited-1');
    expect(inviteUserByEmailMock).toHaveBeenCalled();
  });

  it('rejects an invite when the workspace is at its user limit', async () => {
    getUserLimitStatusMock.mockResolvedValue({
      enabled: true,
      limit: 10,
      used: 10,
    });

    await expect(
      service.createUser('admin-1', {
        name: 'New Person',
        email: 'new@example.com',
        role: 'member',
        redirectTo: 'http://localhost:3000/auth/callback',
      })
    ).rejects.toMatchObject({ status: 409 });

    expect(inviteUserByEmailMock).not.toHaveBeenCalled();
  });
});

describe('UsersService.updateUser', () => {
  const service = new UsersService(usersRepository, mockDb);

  beforeEach(() => {
    vi.clearAllMocks();
    updateUserByIdMock.mockResolvedValue({ error: null });
    selectSingleMock.mockResolvedValue({
      data: { role: 'admin' },
      error: null,
    });
    countOtherActiveAdminsMock.mockResolvedValue(1);
  });

  it('rejects changing your own role', async () => {
    findByIdMock.mockResolvedValue({
      ...baseUser,
      id: 'admin-1',
      role: 'admin',
    });

    await expect(
      service.updateUser(
        'admin-1',
        'admin-1',
        { name: 'Pat', role: 'member' },
        baseUser.updated_at
      )
    ).rejects.toThrow(/own workspace role/i);

    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rejects demoting the last active admin', async () => {
    findByIdMock.mockResolvedValue({
      ...baseUser,
      id: 'admin-2',
      role: 'admin',
    });
    countOtherActiveAdminsMock.mockResolvedValue(0);

    await expect(
      service.updateUser(
        'admin-1',
        'admin-2',
        { name: 'Pat', role: 'manager' },
        baseUser.updated_at
      )
    ).rejects.toThrow(/at least one active admin/i);

    expect(updateMock).not.toHaveBeenCalled();
  });

  it('allows another admin to change a non-last admin role', async () => {
    findByIdMock.mockResolvedValue({
      ...baseUser,
      id: 'admin-2',
      role: 'admin',
    });
    countOtherActiveAdminsMock.mockResolvedValue(1);
    updateMock.mockResolvedValue({
      ...baseUser,
      id: 'admin-2',
      role: 'manager',
    });

    const result = await service.updateUser(
      'admin-1',
      'admin-2',
      { name: 'Pat', role: 'manager' },
      baseUser.updated_at
    );

    expect(result.role).toBe('manager');
    expect(updateMock).toHaveBeenCalled();
  });
});
