'use client';

import { useEffect, useRef } from 'react';
import { useScopedTableRealtime } from '@/lib/realtime/use-scoped-table-realtime';

const ISSUES_REALTIME_DEBOUNCE_MS = 250;

type UseIssuesRealtimeOptions = {
  readonly enabled: boolean;
  readonly projectId?: string | null;
  readonly onChange: () => void;
};

/**
 * Refresh the Issues workspace when GitHub webhook sync writes
 * `version_control_issues`. Debounced because GitHub emits several issue
 * events for one create/edit.
 */
export function useIssuesRealtime({
  enabled,
  projectId,
  onChange,
}: UseIssuesRealtimeOptions): void {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scopedProjectId =
    typeof projectId === 'string' && projectId.trim().length > 0
      ? projectId.trim()
      : null;

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  useScopedTableRealtime({
    enabled,
    channelPrefix: 'vc-issues',
    table: 'version_control_issues',
    filter: scopedProjectId ? `project_id=eq.${scopedProjectId}` : undefined,
    scopeKey: scopedProjectId ?? 'all',
    onChange: () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        onChangeRef.current();
      }, ISSUES_REALTIME_DEBOUNCE_MS);
    },
  });
}
