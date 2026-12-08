import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Settings, Shelf, Story } from './types';
import { DEFAULT_MODEL } from './catalog';

interface Schema extends DBSchema {
  shelves: { key: string; value: Shelf };
  stories: { key: string; value: Story };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('polyglot-storyteller', 1, {
    upgrade(database) {
      database.createObjectStore('shelves', { keyPath: 'id' });
      database.createObjectStore('stories', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

export async function loadLibrary(): Promise<{ shelves: Shelf[]; stories: Story[] }> {
  const database = await db();
  const [shelves, stories] = await Promise.all([database.getAll('shelves'), database.getAll('stories')]);
  return { shelves, stories };
}

export async function saveShelf(shelf: Shelf): Promise<void> {
  await (await db()).put('shelves', shelf);
}

export async function removeShelf(id: string): Promise<void> {
  await (await db()).delete('shelves', id);
}

export async function saveStory(story: Story): Promise<void> {
  await (await db()).put('stories', story);
}

export async function removeStory(id: string): Promise<void> {
  await (await db()).delete('stories', id);
}

export async function clearLibrary(): Promise<void> {
  const database = await db();
  await Promise.all([database.clear('shelves'), database.clear('stories')]);
}

const SETTINGS_KEY = 'polyglot-storyteller.settings';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  geminiKey: '',
  remoteModels: {},
  model: DEFAULT_MODEL,
  interests: [],
  onboarded: false,
  textScale: 1,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in private browsing; the app still works for the session.
  }
}

export function clearSettings(): void {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // Nothing to do.
  }
}
