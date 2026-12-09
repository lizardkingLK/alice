'use client';

import { useEffect, useRef } from 'react';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { createClient } from '@/lib/supabase/client';
import {
  normalizeWorkItemRealtimeRow,
  type WorkItemProjectKeyResolver,
} from './apply-realtime-work-item-row';

type UseWorkItemsRealtimeOptions = {
  readonly enabled: boolean;
  /** Channel name prefix, e.g. `board-work-items` or `calendar-work-items`. */
  readonly channelPrefix: string;
  readonly projectId: string | null;
  /**
   * When false, a `null` `projectId` will not open an unfiltered `:all` channel.
   * Defaults to `true` for intentional All Projects views; empty strings never subscribe.
   */
  readonly allowUnscopedAll?: boolean;
  /** Optional project key lookup used to derive `work_item_key` on flat Realtime rows. */
  readonly resolveProjectKey?: WorkItemProjectKeyResolver;
  // eslint-disable-next-line no-unused-vars -- callback
  readonly onRow: (row: Partial<DbWorkItem> & { id: string }) => void;
  /** Optional INSERT handler; when provided, subscribes to INSERT and normalizes rows. */
  // eslint-disable-next-line no-unused-vars -- callback
  readonly onInsert?: (row: Partial<DbWorkItem> & { id: string }) => void;
};

/**
 * Subscribe to `work_items` UPDATE (and optional INSERT) via Supabase realtime.
 * When `projectId` is set, filters the channel to that project.
 * Incoming rows are normalized so `work_item_key` and `jira_issue_key` stay consistent.
 */
export function useWorkItemsRealtime(
  options: UseWorkItemsRealtimeOptions
): void {
  const {
    enabled,
    channelPrefix,
    projectId,
    allowUnscopedAll = true,
    resolveProjectKey,
    onRow,
    onInsert,
  } = options;
  const onRowRef = useRef(onRow);
  onRowRef.current = onRow;
  const onInsertRef = useRef(onInsert);
  onInsertRef.current = onInsert;
  const resolveProjectKeyRef = useRef(resolveProjectKey);
  resolveProjectKeyRef.current = resolveProjectKey;
  const subscribeInsert = Boolean(onInsert);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Empty/whitespace projectId is treated as transitional — never open `:all`.
    if (typeof projectId === 'string' && projectId.trim().length === 0) {
      return;
    }

    const scopedProjectId = projectId ? projectId.trim() : null;
    if (!scopedProjectId && !allowUnscopedAll) {
      return;
    }

    let disposed = false;
    const supabase = createClient();
    const filter = scopedProjectId
      ? `project_id=eq.${scopedProjectId}`
      : undefined;
    const channelName = scopedProjectId
      ? `${channelPrefix}:${scopedProjectId}`
      : `${channelPrefix}:all`;

    const toNormalizedRow = (payload: {
      new?: unknown;
    }): (Partial<DbWorkItem> & { id: string }) | null => {
      const row = payload.new as Partial<DbWorkItem> & { id?: string };
      if (!row?.id || typeof row.id !== 'string') {
        return null;
      }
      if (
        scopedProjectId &&
        typeof row.project_id === 'string' &&
        row.project_id !== scopedProjectId
      ) {
        return null;
      }
      return normalizeWorkItemRealtimeRow(
        { ...row, id: row.id },
        { resolveProjectKey: resolveProjectKeyRef.current }
      );
    };

    const channel = supabase.channel(channelName).on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'work_items',
        ...(filter ? { filter } : {}),
      },
      (payload) => {
        if (disposed) {
          return;
        }
        const normalized = toNormalizedRow(payload);
        if (normalized) {
          onRowRef.current(normalized);
        }
      }
    );

    if (subscribeInsert) {
      channel.on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'work_items',
          ...(filter ? { filter } : {}),
        },
        (payload) => {
          if (disposed) {
            return;
          }
          const normalized = toNormalizedRow(payload);
          if (normalized) {
            onInsertRef.current?.(normalized);
          }
        }
      );
    }

    channel.subscribe();

    return () => {
      disposed = true;
      supabase.removeChannel(channel);
    };
  }, [enabled, channelPrefix, projectId, allowUnscopedAll, subscribeInsert]);
}
