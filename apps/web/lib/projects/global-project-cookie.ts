import type { Project } from '@/app/projects/_services/projects.mutations.shared';

/** Cookie name for the user-scoped global active project selection. */
export const GLOBAL_PROJECT_COOKIE_NAME = 'alice_active_project';

/** Sentinel representing explicit "All Projects" selection. */
export const GLOBAL_PROJECT_ALL = 'all';

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Same-tab event emitted whenever the global project cookie changes. */
export const GLOBAL_PROJECT_CHANGED_EVENT = 'alice:global-project-changed';

export type GlobalProjectOption = {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  /** Optional branding logo for collapsed sidebar trigger. */
  readonly logoUrl?: string | null;
};

/**
 * Persisted cookie payload. Intentionally stores only `{ userId, projectId }`;
 * project keys are always resolved from current authorized project data.
 */
export type GlobalProjectCookiePayload = {
  readonly userId: string;
  readonly projectId: string;
};

export type GlobalProjectChangedDetail = {
  readonly userId: string | null;
  readonly projectId: string | null;
};

function normalizeNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function encodeGlobalProjectCookie(
  payload: GlobalProjectCookiePayload
): string | null {
  const userId = normalizeNonEmptyString(payload.userId);
  const projectId = normalizeNonEmptyString(payload.projectId);
  if (!userId || !projectId || projectId === GLOBAL_PROJECT_ALL) {
    return null;
  }

  return encodeURIComponent(JSON.stringify({ userId, projectId }));
}

function normalizeCookieRecord(
  value: unknown
): GlobalProjectCookiePayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const userId = normalizeNonEmptyString(record.userId);
  const projectId = normalizeNonEmptyString(record.projectId);
  if (!userId || !projectId || projectId === GLOBAL_PROJECT_ALL) {
    return null;
  }

  return { userId, projectId };
}

/**
 * Parse raw cookie value into `{ userId, projectId }`.
 * Malformed JSON, invalid shapes, or `"all"` return `null`.
 */
export function parseGlobalProjectCookie(
  raw: string | undefined | null
): GlobalProjectCookiePayload | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }

  try {
    return normalizeCookieRecord(
      JSON.parse(decodeURIComponent(raw)) as unknown
    );
  } catch {
    try {
      return normalizeCookieRecord(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }
}

/**
 * Extract the stored `projectId` only when the cookie belongs to `userId`.
 * User mismatches and invalid payloads return `null`.
 */
export function readGlobalProjectCookieForUser(
  raw: string | undefined | null,
  userId: string | null | undefined
): string | null {
  const normalizedUserId = normalizeNonEmptyString(userId);
  if (!normalizedUserId) {
    return null;
  }

  const payload = parseGlobalProjectCookie(raw);
  if (payload?.userId !== normalizedUserId) {
    return null;
  }

  return payload.projectId;
}

function emitGlobalProjectChanged(detail: GlobalProjectChangedDetail): void {
  if (globalThis.window === undefined) {
    return;
  }

  globalThis.window.dispatchEvent(
    new CustomEvent<GlobalProjectChangedDetail>(GLOBAL_PROJECT_CHANGED_EVENT, {
      detail,
    })
  );
}

/** Clear `alice_active_project` cookie (representing All Projects). */
export function clearGlobalProjectCookie(userId?: string | null): void {
  if (typeof document === 'undefined') {
    return;
  }

  document.cookie = [
    `${GLOBAL_PROJECT_COOKIE_NAME}=`,
    'path=/',
    'max-age=0',
    'SameSite=Lax',
  ].join('; ');

  emitGlobalProjectChanged({
    userId: normalizeNonEmptyString(userId),
    projectId: null,
  });
}

/**
 * Persist a concrete project selection for `userId`, or clear the cookie when
 * `projectId` is `null` / `"all"`.
 */
export function writeGlobalProjectCookie(
  userId: string | null | undefined,
  projectId: string | null | undefined
): void {
  if (typeof document === 'undefined') {
    return;
  }

  const normalizedUserId = normalizeNonEmptyString(userId);
  if (!normalizedUserId) {
    return;
  }

  const normalizedProjectId = normalizeNonEmptyString(projectId);
  if (!normalizedProjectId || normalizedProjectId === GLOBAL_PROJECT_ALL) {
    clearGlobalProjectCookie(normalizedUserId);
    return;
  }

  const encoded = encodeGlobalProjectCookie({
    userId: normalizedUserId,
    projectId: normalizedProjectId,
  });
  if (!encoded) {
    clearGlobalProjectCookie(normalizedUserId);
    return;
  }

  document.cookie = [
    `${GLOBAL_PROJECT_COOKIE_NAME}=${encoded}`,
    'path=/',
    `max-age=${COOKIE_MAX_AGE_SECONDS}`,
    'SameSite=Lax',
  ].join('; ');

  emitGlobalProjectChanged({
    userId: normalizedUserId,
    projectId: normalizedProjectId,
  });
}

/** Minimal serializable projection of authorized active projects for client context. */
export function toGlobalProjectOptions(
  projects: readonly Pick<Project, 'id' | 'key' | 'name' | 'logo_url'>[]
): GlobalProjectOption[] {
  return projects.map((project) => ({
    id: project.id,
    key: project.key.trim(),
    name: project.name,
    logoUrl: project.logo_url ?? null,
  }));
}
