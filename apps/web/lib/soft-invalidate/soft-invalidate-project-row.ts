import { workflowConfigStamp } from './workflow-config-stamp';

export type SoftInvalidateProjectRow = {
  readonly id?: string;
  readonly key?: string;
  readonly updated_at?: string;
  readonly updated_by?: string | null;
  readonly workflow_config?: unknown;
  /**
   * Internal DB counter present on raw Postgres Realtime payloads.
   * Never surfaced to UI; used only to detect counter-only updates.
   */
  readonly last_work_item_number?: number;
};

export type SoftInvalidateProjectBaseline = {
  readonly key?: string;
  readonly stamp: string;
  readonly updatedAt: string;
};

/**
 * Returns true when a projects Realtime UPDATE only bumped the internal
 * `last_work_item_number` counter (e.g. from the DB trigger on work item
 * creation/move) and left `key`, `workflow_config`, and `updated_at` unchanged.
 */
export function isCounterOnlyProjectRealtimeUpdate(options: {
  readonly row: SoftInvalidateProjectRow;
  readonly baseline: SoftInvalidateProjectBaseline;
  readonly oldRow?: SoftInvalidateProjectRow | null;
}): boolean {
  const { row, baseline, oldRow } = options;
  const nextStamp = workflowConfigStamp(row.workflow_config);
  if (nextStamp !== baseline.stamp) {
    return false;
  }
  if (
    typeof row.key === 'string' &&
    typeof baseline.key === 'string' &&
    row.key !== baseline.key
  ) {
    return false;
  }
  if (
    oldRow &&
    typeof oldRow.last_work_item_number === 'number' &&
    typeof row.last_work_item_number === 'number'
  ) {
    return oldRow.last_work_item_number !== row.last_work_item_number;
  }
  if (
    typeof row.last_work_item_number === 'number' &&
    typeof row.updated_at === 'string' &&
    row.updated_at === baseline.updatedAt
  ) {
    return true;
  }
  return false;
}

/**
 * Decide whether a projects UPDATE should soft-invalidate workflow/key UI.
 * Own updates (updated_by === viewer) refresh the baseline silently.
 * Counter-only updates (`last_work_item_number` bumps) are ignored.
 */
export function applyProjectWorkflowUpdate(options: {
  readonly row: SoftInvalidateProjectRow;
  readonly baseline: SoftInvalidateProjectBaseline;
  readonly viewerUserId: string | null;
  readonly oldRow?: SoftInvalidateProjectRow | null;
}): {
  readonly nextBaseline: SoftInvalidateProjectBaseline;
  readonly shouldInvalidate: boolean;
  readonly workflowChanged: boolean;
  readonly keyChanged: boolean;
  readonly isCounterOnly: boolean;
} {
  const { row, baseline, viewerUserId, oldRow } = options;
  const nextStamp = workflowConfigStamp(row.workflow_config);
  const nextUpdatedAt =
    typeof row.updated_at === 'string' && row.updated_at.length > 0
      ? row.updated_at
      : baseline.updatedAt;
  const nextKey =
    typeof row.key === 'string' && row.key.length > 0 ? row.key : baseline.key;

  const nextBaseline: SoftInvalidateProjectBaseline = {
    ...(nextKey !== undefined ? { key: nextKey } : {}),
    stamp: nextStamp,
    updatedAt: nextUpdatedAt,
  };

  const workflowChanged = nextStamp !== baseline.stamp;
  const keyChanged =
    typeof row.key === 'string' &&
    typeof baseline.key === 'string' &&
    row.key !== baseline.key;
  const isCounterOnly = isCounterOnlyProjectRealtimeUpdate({
    row,
    baseline,
    oldRow,
  });

  if (!workflowChanged && !keyChanged) {
    return {
      nextBaseline,
      shouldInvalidate: false,
      workflowChanged: false,
      keyChanged: false,
      isCounterOnly,
    };
  }

  if (viewerUserId && row.updated_by === viewerUserId) {
    return {
      nextBaseline,
      shouldInvalidate: false,
      workflowChanged,
      keyChanged,
      isCounterOnly: false,
    };
  }

  return {
    nextBaseline,
    shouldInvalidate: true,
    workflowChanged,
    keyChanged,
    isCounterOnly: false,
  };
}

/**
 * Evaluate a focus/visibility re-fetched project baseline against the previous
 * baseline. Counter-only updates do not change `stamp` or `key`.
 */
export function evaluateProjectBaselineFocusChange(
  baseline: SoftInvalidateProjectBaseline,
  next: SoftInvalidateProjectBaseline
): {
  readonly workflowChanged: boolean;
  readonly keyChanged: boolean;
  readonly shouldInvalidate: boolean;
} {
  const workflowChanged = next.stamp !== baseline.stamp;
  const keyChanged =
    typeof next.key === 'string' &&
    typeof baseline.key === 'string' &&
    next.key !== baseline.key;
  return {
    workflowChanged,
    keyChanged,
    shouldInvalidate: workflowChanged || keyChanged,
  };
}
