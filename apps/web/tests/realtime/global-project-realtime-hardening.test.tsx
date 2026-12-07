import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useScopedTableRealtime } from '@/lib/realtime/use-scoped-table-realtime';
import { useWorkItemsRealtime } from '@/lib/work-items/use-work-items-realtime';
import { SoftInvalidateProvider } from '@/components/soft-invalidate/soft-invalidate-provider';
import { useSoftInvalidateProject } from '@/lib/soft-invalidate/use-soft-invalidate-project';

type MockListener = {
  readonly event: string;
  // eslint-disable-next-line no-unused-vars -- mock listener signature
  readonly handler: (payload: { new?: unknown; old?: unknown }) => void;
};

type MockChannel = {
  readonly name: string;
  readonly listeners: MockListener[];
  readonly on: (
    // eslint-disable-next-line no-unused-vars -- mock signature
    type: string,
    // eslint-disable-next-line no-unused-vars -- mock signature
    opts: { event: string },
    // eslint-disable-next-line no-unused-vars -- mock signature
    handler: (payload: { new?: unknown; old?: unknown }) => void
  ) => MockChannel;
  readonly subscribe: ReturnType<typeof vi.fn>;
};

const createdChannels: MockChannel[] = [];
const removeChannelMock = vi.fn();
const refreshMock = vi.fn();
const invalidateProjectDropdownCacheMock = vi.fn(async () => {});

type Deferred<T> = {
  readonly promise: Promise<T>;
  // eslint-disable-next-line no-unused-vars -- deferred resolver
  readonly resolve: (value: T) => void;
};

function createDeferred<T>(): Deferred<T> {
  // eslint-disable-next-line no-unused-vars -- deferred resolver
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let projectBaselineResolver: (
  // eslint-disable-next-line no-unused-vars -- mock resolver
  projectId: string
) => Promise<{
  data: { key: string; updated_at: string; workflow_config: unknown } | null;
  error: null;
}> = async (projectId) => ({
  data: {
    key: projectId.toUpperCase(),
    updated_at: '2026-01-01T00:00:00Z',
    workflow_config: { v: 1 },
  },
  error: null,
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock('@/app/projects/_services/projects.cache.actions.server', () => ({
  invalidateProjectDropdownCache: () => invalidateProjectDropdownCacheMock(),
}));

function createMockFrom(table: string) {
  return {
    select: () => ({
      eq: (_col: string, val: string) => ({
        maybeSingle: () =>
          table === 'projects'
            ? projectBaselineResolver(val)
            : Promise.resolve({ data: { role: 'member' }, error: null }),
      }),
    }),
  };
}

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: (name: string) => {
      const ch: MockChannel = {
        name,
        listeners: [],
        on: (_type, opts, handler) => {
          ch.listeners.push({ event: opts.event, handler });
          return ch;
        },
        subscribe: vi.fn(),
      };
      createdChannels.push(ch);
      return ch;
    },
    removeChannel: (ch: MockChannel) => removeChannelMock(ch),
    from: createMockFrom,
  }),
}));

describe('Phase 6 Realtime subscription hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createdChannels.length = 0;
  });

  it('useScopedTableRealtime cleans up and ignores stale callbacks across rapid A -> B -> C switches', () => {
    const onChange = vi.fn();
    const { rerender } = renderHook(
      ({ scopeKey }: { scopeKey: string }) =>
        useScopedTableRealtime({
          enabled: true,
          channelPrefix: 'test-scope',
          table: 'projects',
          filter: `id=eq.${scopeKey}`,
          scopeKey,
          events: ['UPDATE'],
          onChange,
        }),
      { initialProps: { scopeKey: 'proj-a' } }
    );

    rerender({ scopeKey: 'proj-b' });
    rerender({ scopeKey: 'proj-c' });

    expect(createdChannels.map((c) => c.name)).toEqual([
      'test-scope:proj-a',
      'test-scope:proj-b',
      'test-scope:proj-c',
    ]);
    expect(removeChannelMock).toHaveBeenCalledTimes(2);

    // Late events on torn-down A and B channels are dropped.
    createdChannels[0]!.listeners[0]!.handler({ new: { id: 'proj-a' } });
    createdChannels[1]!.listeners[0]!.handler({ new: { id: 'proj-b' } });
    expect(onChange).not.toHaveBeenCalled();

    // Active C channel event is delivered.
    createdChannels[2]!.listeners[0]!.handler({ new: { id: 'proj-c' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      eventType: 'UPDATE',
      new: { id: 'proj-c' },
      old: null,
    });
  });

  it('useWorkItemsRealtime drops stale/cross-project events, avoids transitional :all, and preserves Day 110 key normalization', () => {
    const onRow = vi.fn();
    const onInsert = vi.fn();
    const keyMap = new Map([['proj-c', 'GAMMA']]);

    const { rerender } = renderHook(
      ({
        projectId,
        allowUnscopedAll = true,
      }: {
        projectId: string | null;
        allowUnscopedAll?: boolean;
      }) =>
        useWorkItemsRealtime({
          enabled: true,
          channelPrefix: 'board-work-items',
          projectId,
          allowUnscopedAll,
          resolveProjectKey: keyMap,
          onRow,
          onInsert,
        }),
      {
        initialProps: {
          projectId: '' as string | null,
          allowUnscopedAll: true,
        },
      }
    );

    // Empty string never opens `:all`.
    expect(createdChannels).toHaveLength(0);

    // `null` with `allowUnscopedAll: false` never opens `:all`.
    rerender({ projectId: null, allowUnscopedAll: false });
    expect(createdChannels).toHaveLength(0);

    // Rapid A -> B -> C switching.
    rerender({ projectId: 'proj-a', allowUnscopedAll: false });
    rerender({ projectId: 'proj-b', allowUnscopedAll: false });
    rerender({ projectId: 'proj-c', allowUnscopedAll: false });

    expect(createdChannels.map((c) => c.name)).toEqual([
      'board-work-items:proj-a',
      'board-work-items:proj-b',
      'board-work-items:proj-c',
    ]);
    expect(removeChannelMock).toHaveBeenCalledTimes(2);

    // Stale event from A is dropped.
    createdChannels[0]!.listeners[0]!.handler({
      new: { id: 'wi-a', project_id: 'proj-a', work_item_number: 1 },
    });
    expect(onRow).not.toHaveBeenCalled();

    // Cross-project row delivered on C channel is dropped.
    createdChannels[2]!.listeners[0]!.handler({
      new: { id: 'wi-b', project_id: 'proj-b', work_item_number: 2 },
    });
    expect(onRow).not.toHaveBeenCalled();

    // Valid C row preserves Day 110 work_item_key normalization.
    createdChannels[2]!.listeners[0]!.handler({
      new: { id: 'wi-c', project_id: 'proj-c', work_item_number: 42 },
    });
    expect(onRow).toHaveBeenCalledTimes(1);
    expect(onRow.mock.calls[0]?.[0]).toMatchObject({
      id: 'wi-c',
      work_item_key: 'GAMMA-42',
    });
  });
});

function ProjectWatcher({ projectId }: { readonly projectId: string }) {
  useSoftInvalidateProject(projectId);
  return null;
}

describe('Phase 6 SoftInvalidateProvider rapid-switch & Day 110 hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createdChannels.length = 0;
  });

  it('resets baseline on A -> B switch, ignores stale focus fetch from A, and preserves counter-only no-op', async () => {
    const fetchA = createDeferred<{
      data: {
        key: string;
        updated_at: string;
        workflow_config: unknown;
      } | null;
      error: null;
    }>();
    const fetchAFocus = createDeferred<{
      data: {
        key: string;
        updated_at: string;
        workflow_config: unknown;
      } | null;
      error: null;
    }>();
    const fetchB = createDeferred<{
      data: {
        key: string;
        updated_at: string;
        workflow_config: unknown;
      } | null;
      error: null;
    }>();

    let aCalls = 0;
    projectBaselineResolver = (projectId) => {
      if (projectId === 'proj-a') {
        aCalls += 1;
        return aCalls === 1 ? fetchA.promise : fetchAFocus.promise;
      }
      return fetchB.promise;
    };

    const { rerender } = render(
      <SoftInvalidateProvider userId="user-1" initialRole="member">
        <ProjectWatcher projectId="proj-a" />
      </SoftInvalidateProvider>
    );

    await act(async () => {
      fetchA.resolve({
        data: {
          key: 'ALPHA',
          updated_at: '2026-01-01T00:00:00Z',
          workflow_config: { v: 'a' },
        },
        error: null,
      });
    });

    // Trigger visibilitychange on proj-a (slow fetch in flight).
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Switch immediately to proj-b before proj-a focus fetch resolves.
    rerender(
      <SoftInvalidateProvider userId="user-1" initialRole="member">
        <ProjectWatcher projectId="proj-b" />
      </SoftInvalidateProvider>
    );

    // Realtime event arriving on proj-b BEFORE fetchB resolves must NOT compare against proj-a's baseline.
    const projBChannel = createdChannels.find(
      (c) => c.name === 'soft-invalidate-workflow:proj-b'
    );
    expect(projBChannel).toBeDefined();
    act(() => {
      projBChannel!.listeners[0]!.handler({
        new: {
          id: 'proj-b',
          key: 'BETA',
          updated_at: '2026-01-02T00:00:00Z',
          workflow_config: { v: 'b' },
        },
      });
    });
    expect(screen.queryByRole('status')).toBeNull();

    // Now resolve proj-b baseline, then resolve stale proj-a focus fetch (with different workflow_config).
    await act(async () => {
      fetchB.resolve({
        data: {
          key: 'BETA',
          updated_at: '2026-01-02T00:00:00Z',
          workflow_config: { v: 'b' },
        },
        error: null,
      });
      fetchAFocus.resolve({
        data: {
          key: 'ALPHA_RENAMED',
          updated_at: '2026-01-03T00:00:00Z',
          workflow_config: { v: 'a-changed' },
        },
        error: null,
      });
    });

    // Stale focus fetch from proj-a must be ignored (no stale banner, no cache invalidation).
    expect(screen.queryByRole('status')).toBeNull();
    expect(invalidateProjectDropdownCacheMock).not.toHaveBeenCalled();

    // Day 110 counter-only update on proj-b (work_item_seq bump, same workflow_config & key) stays silent.
    act(() => {
      projBChannel!.listeners[0]!.handler({
        new: {
          id: 'proj-b',
          key: 'BETA',
          updated_at: '2026-01-02T00:01:00Z',
          workflow_config: { v: 'b' },
          work_item_seq: 11,
        },
        old: {
          id: 'proj-b',
          key: 'BETA',
          work_item_seq: 10,
        },
      });
    });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
