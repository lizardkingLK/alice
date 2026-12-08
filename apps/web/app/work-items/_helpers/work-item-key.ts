import {
  formatWorkItemKey as formatProjectWorkItemKey,
  jiraIssueKeyFromPmExternal,
} from '@repo/types';

export type WorkItemKeyLike = {
  readonly id?: string;
  readonly work_item_key?: string | null;
  readonly work_item_number?: number | null;
  readonly jira_issue_key?: string | null;
  readonly pm_external?: unknown;
  readonly project?: { readonly key?: string | null } | null;
};

/**
 * Resolve the canonical incremental work item identifier (e.g. `PBD-13`).
 * Uses `work_item_key` when present, otherwise derives from the current project
 * key and `work_item_number`. Returns `null` when unavailable — never
 * fabricates a UUID-based key and never conflates external Jira keys.
 */
export function resolveWorkItemDisplayKey(
  workItem: WorkItemKeyLike,
  fallbackProjectKey?: string | null
): string | null {
  const existing = workItem.work_item_key?.trim();
  if (existing) {
    return existing;
  }
  return formatProjectWorkItemKey(
    workItem.project?.key ?? fallbackProjectKey,
    workItem.work_item_number
  );
}

/** Resolve the external Jira issue key separately from `work_item_key`. */
export function resolveWorkItemJiraKey(
  workItem: Pick<WorkItemKeyLike, 'jira_issue_key' | 'pm_external'>
): string | null {
  return (
    workItem.jira_issue_key?.trim() ||
    jiraIssueKeyFromPmExternal(workItem.pm_external)?.trim() ||
    null
  );
}

/**
 * Display key for work item badges/labels.
 * Returns the real incremental key (`PBD-13`) or `null` when unavailable.
 */
export function formatWorkItemKey(
  workItem: WorkItemKeyLike,
  fallbackProjectKey?: string | null
): string | null {
  return resolveWorkItemDisplayKey(workItem, fallbackProjectKey);
}
