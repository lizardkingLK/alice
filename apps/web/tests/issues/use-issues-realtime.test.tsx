import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIssuesRealtime } from '@/app/issues/_hooks/use-issues-realtime';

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
    opts: { event: string; filter?: string; table?: string },
    // eslint-disable-next-line no-unused-vars -- mock signature
    handler: (payload: { new?: unknown; old?: unknown }) => void
  ) => MockChannel;
  readonly subscribe: ReturnType<typeof vi.fn>;
};

const createdChannels: MockChannel[] = [];
const removeChannelMock = vi.fn();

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
  }),
}));

describe('useIssuesRealtime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    createdChannels.length = 0;
    removeChannelMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('subscribes to the selected project and debounces refresh', () => {
    const onChange = vi.fn();

    renderHook(() =>
      useIssuesRealtime({
        enabled: true,
        projectId: 'proj-this',
        onChange,
      })
    );

    expect(createdChannels).toHaveLength(1);
    expect(createdChannels[0]?.name).toBe('vc-issues:proj-this');
    expect(
      createdChannels[0]?.listeners.map((listener) => listener.event)
    ).toEqual(['INSERT', 'UPDATE', 'DELETE']);

    createdChannels[0]?.listeners[0]?.handler({
      new: { id: 'issue-1', project_id: 'proj-this' },
    });
    createdChannels[0]?.listeners[1]?.handler({
      new: { id: 'issue-1', project_id: 'proj-this' },
    });
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(250);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe when disabled', () => {
    renderHook(() =>
      useIssuesRealtime({
        enabled: false,
        projectId: 'proj-this',
        onChange: vi.fn(),
      })
    );

    expect(createdChannels).toHaveLength(0);
  });
});
