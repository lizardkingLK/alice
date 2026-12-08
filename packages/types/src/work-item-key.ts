/**
 * Project-scoped, human-readable work item identifier (e.g. `PBD-13`).
 *
 * The number is allocated by the database (`work_items.work_item_number`);
 * this module only formats it. The key is derived at read time from the
 * *current* project key, so it is never stored. It is distinct from the
 * external Jira key (`jira_issue_key` / `pm_external`) and the UUID `id`.
 */

export type WorkItemKeyFields = {
  work_item_number: number;
  work_item_key: string;
};

/** Returns `null` when the project key or number is not a valid identifier. */
export function formatWorkItemKey(
  projectKey: string | null | undefined,
  workItemNumber: number | null | undefined
): string | null {
  const key = projectKey?.trim();
  if (!key) {
    return null;
  }
  if (
    typeof workItemNumber !== 'number' ||
    !Number.isInteger(workItemNumber) ||
    workItemNumber < 1
  ) {
    return null;
  }
  return `${key}-${workItemNumber}`;
}

/**
 * Adds `work_item_key` to a row that carries `work_item_number` and the
 * current project key (`project.key`). Key is `null` when it cannot be
 * derived (missing project, or number not yet allocated).
 */
export function withWorkItemKeyDtoField<
  T extends {
    work_item_number: number;
    project?: { key: string } | null;
  },
>(row: T): T & { work_item_key: string | null } {
  return {
    ...row,
    work_item_key: formatWorkItemKey(row.project?.key, row.work_item_number),
  };
}
