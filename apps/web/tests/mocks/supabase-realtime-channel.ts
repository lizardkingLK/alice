import { vi } from 'vitest';

export function createClient() {
  return {
    channel: () => {
      const channel = {
        on: () => channel,
        subscribe: vi.fn(),
      };
      return channel;
    },
    removeChannel: vi.fn(),
  };
}
