/**
 * Dynamic Fields JSON Schema editor panel open/collapsed preference.
 * Cookie for SSR seed; localStorage mirrors the same boolean per user.
 */

import { createBooleanLocalPreference } from '@/lib/local-preference/create-boolean-local-preference';

export const PROJECT_FIELDS_EDITOR_COOKIE_NAME = 'project_fields_editor_open';
export const PROJECT_FIELDS_EDITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

const projectFieldsEditorLocalPreference = createBooleanLocalPreference({
  storagePrefix: 'alice:project-fields-editor-open:v1:',
  defaultValue: true,
});

export const projectFieldsEditorOpenStorageKey =
  projectFieldsEditorLocalPreference.storageKey;

export const readProjectFieldsEditorOpenLocal =
  projectFieldsEditorLocalPreference.read;

export const writeProjectFieldsEditorOpenLocal =
  projectFieldsEditorLocalPreference.write;

export function parseProjectFieldsEditorOpenCookie(
  value: string | undefined
): boolean {
  if (value === undefined) {
    return true;
  }
  return value === 'true';
}

/** Client: persist toggle so the next SSR paint matches. */
export function writeProjectFieldsEditorOpenCookie(open: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.cookie = `${PROJECT_FIELDS_EDITOR_COOKIE_NAME}=${open}; path=/; max-age=${PROJECT_FIELDS_EDITOR_COOKIE_MAX_AGE}`;
}

/** Write cookie + localStorage together. */
export function persistProjectFieldsEditorOpen(
  userId: string | null | undefined,
  open: boolean
): void {
  writeProjectFieldsEditorOpenCookie(open);
  writeProjectFieldsEditorOpenLocal(userId, open);
}
