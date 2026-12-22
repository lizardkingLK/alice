import { vi, type Mock } from 'vitest';

type RealtimeChannelMock = {
  readonly on: () => RealtimeChannelMock;
  readonly subscribe: Mock;
};

type SupabaseRealtimeClientMock = {
  readonly channel: () => RealtimeChannelMock;
  readonly removeChannel: Mock;
};

export function createClient(): SupabaseRealtimeClientMock {
  return {
    channel: () => {
      const channel: RealtimeChannelMock = {
        on: () => channel,
        subscribe: vi.fn(),
      };
      return channel;
    },
    removeChannel: vi.fn(),
  };
}
