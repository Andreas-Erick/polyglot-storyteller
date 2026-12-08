import type { LibraryStorage } from '../src/lib/library';
import type { Settings, Shelf, Story } from '../src/lib/types';

export const DEFAULTS: Settings = { apiKey: '', geminiKey: '', remoteModels: {}, model: 'model-a', interests: [], onboarded: true, textScale: 1 };

/**
 * The in-memory storage adapter: the same interface as IndexedDB + localStorage, inspectable by the tests.
 * storage-contract.test.ts checks that it behaves like the real adapter in db.ts.
 */
export function memoryStorage(initial: { settings?: Partial<Settings>; shelves?: Shelf[]; stories?: Story[] } = {}) {
  const shelves = new Map((initial.shelves ?? []).map((s) => [s.id, s]));
  const stories = new Map((initial.stories ?? []).map((s) => [s.id, s]));
  let settings: Settings | null = initial.settings ? { ...DEFAULTS, ...initial.settings } : null;
  const storage: LibraryStorage = {
    loadLibrary: async () => ({ shelves: [...shelves.values()], stories: [...stories.values()] }),
    saveShelf: async (s) => void shelves.set(s.id, s),
    removeShelf: async (id) => void shelves.delete(id),
    saveStory: async (s) => void stories.set(s.id, s),
    removeStory: async (id) => void stories.delete(id),
    clearLibrary: async () => {
      shelves.clear();
      stories.clear();
    },
    loadSettings: () => ({ ...(settings ?? DEFAULTS) }),
    saveSettings: (s) => void (settings = s),
    clearSettings: () => void (settings = null),
  };
  return { storage, shelves, stories };
}
