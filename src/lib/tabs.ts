import type { SyncMessage, TabSync } from './library';

const CHANNEL = 'polyglot-storyteller';
const LOCK_PREFIX = 'polyglot-storyteller.making:';

/**
 * Keeps tabs of the app in step: BroadcastChannel carries every change to the other tabs, and a Web Lock is held
 * on each story while it is being made, so a tab that opens meanwhile can see it is in hand.
 * Where either API is missing (old browsers), that part simply does nothing.
 */
export function browserTabSync(): TabSync {
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

  return {
    publish: (message) => channel?.postMessage(message),
    subscribe: (listener) => {
      if (channel) channel.onmessage = (event: MessageEvent<SyncMessage>) => listener(event.data);
    },
    making: (storyId, task) => (locks ? locks.request(LOCK_PREFIX + storyId, task) : task()),
    beingMadeElsewhere: async () => {
      if (!locks) return new Set();
      try {
        const { held = [] } = await locks.query();
        return new Set(held.map((lock) => lock.name ?? '').filter((name) => name.startsWith(LOCK_PREFIX)).map((name) => name.slice(LOCK_PREFIX.length)));
      } catch {
        return new Set();
      }
    },
  };
}
