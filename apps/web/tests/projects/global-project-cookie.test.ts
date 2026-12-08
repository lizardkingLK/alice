import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GLOBAL_PROJECT_ALL,
  GLOBAL_PROJECT_CHANGED_EVENT,
  GLOBAL_PROJECT_COOKIE_NAME,
  clearGlobalProjectCookie,
  encodeGlobalProjectCookie,
  parseGlobalProjectCookie,
  readGlobalProjectCookieForUser,
  toGlobalProjectOptions,
  writeGlobalProjectCookie,
} from '@/lib/projects/global-project-cookie';

describe('global-project-cookie', () => {
  beforeEach(() => {
    document.cookie = `${GLOBAL_PROJECT_COOKIE_NAME}=; path=/; max-age=0`;
  });

  it('round-trips a valid user-scoped payload', () => {
    const encoded = encodeGlobalProjectCookie({
      userId: 'user-1',
      projectId: 'proj-1',
    });
    expect(encoded).toBeTruthy();
    expect(parseGlobalProjectCookie(encoded)).toEqual({
      userId: 'user-1',
      projectId: 'proj-1',
    });
  });

  it('ignores extra fields such as stored project keys when parsing', () => {
    const raw = encodeURIComponent(
      JSON.stringify({
        userId: 'user-1',
        projectId: 'proj-1',
        projectKey: 'STALE_KEY',
      })
    );
    expect(parseGlobalProjectCookie(raw)).toEqual({
      userId: 'user-1',
      projectId: 'proj-1',
    });
  });

  it('rejects malformed, empty, non-object, or "all" payloads', () => {
    expect(parseGlobalProjectCookie(undefined)).toBeNull();
    expect(parseGlobalProjectCookie('')).toBeNull();
    expect(parseGlobalProjectCookie('not-json')).toBeNull();
    expect(parseGlobalProjectCookie('%E0%A4%A')).toBeNull();
    expect(parseGlobalProjectCookie('[]')).toBeNull();
    expect(
      parseGlobalProjectCookie(JSON.stringify({ userId: 'u1', projectId: '' }))
    ).toBeNull();
    expect(
      parseGlobalProjectCookie(
        JSON.stringify({ userId: 'u1', projectId: GLOBAL_PROJECT_ALL })
      )
    ).toBeNull();
    expect(
      encodeGlobalProjectCookie({ userId: 'u1', projectId: GLOBAL_PROJECT_ALL })
    ).toBeNull();
  });

  it('enforces user scoping when reading cookie for a user', () => {
    const raw = encodeGlobalProjectCookie({
      userId: 'user-1',
      projectId: 'proj-1',
    });
    expect(readGlobalProjectCookieForUser(raw, 'user-1')).toBe('proj-1');
    expect(readGlobalProjectCookieForUser(raw, 'user-2')).toBeNull();
    expect(readGlobalProjectCookieForUser(raw, null)).toBeNull();
  });

  it('writes and clears document.cookie and emits change events', () => {
    const listener = vi.fn();
    window.addEventListener(GLOBAL_PROJECT_CHANGED_EVENT, listener);

    writeGlobalProjectCookie('user-1', 'proj-1');
    expect(document.cookie).toContain(`${GLOBAL_PROJECT_COOKIE_NAME}=`);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({
      userId: 'user-1',
      projectId: 'proj-1',
    });

    writeGlobalProjectCookie('user-1', GLOBAL_PROJECT_ALL);
    expect(document.cookie).not.toContain('proj-1');
    expect(listener).toHaveBeenCalledTimes(2);
    expect((listener.mock.calls[1]?.[0] as CustomEvent).detail).toEqual({
      userId: 'user-1',
      projectId: null,
    });

    clearGlobalProjectCookie('user-1');
    expect(listener).toHaveBeenCalledTimes(3);

    window.removeEventListener(GLOBAL_PROJECT_CHANGED_EVENT, listener);
  });

  it('projects minimal GlobalProjectOption objects with trimmed keys', () => {
    expect(
      toGlobalProjectOptions([
        {
          id: 'p1',
          key: '  ALICE ',
          name: 'Alice Core',
          logo_url: 'https://cdn.example/logo.png',
        },
        { id: 'p2', key: 'BETA', name: 'Beta', logo_url: null },
      ])
    ).toEqual([
      {
        id: 'p1',
        key: 'ALICE',
        name: 'Alice Core',
        logoUrl: 'https://cdn.example/logo.png',
      },
      { id: 'p2', key: 'BETA', name: 'Beta', logoUrl: null },
    ]);
  });
});
