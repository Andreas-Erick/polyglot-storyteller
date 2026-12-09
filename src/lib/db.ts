import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CoverImage, Settings, Shelf, Story } from './types';
import { DEFAULT_MODEL } from './catalog';
import { log } from './log';

interface Schema extends DBSchema {
  shelves: { key: string; value: Shelf };
  stories: { key: string; value: Story };
  /** Cover pictures by story id, kept out of the stories so a story stays small to save and to send between tabs. */
  covers: { key: string; value: CoverImage };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('polyglot-storyteller', 2, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore('shelves', { keyPath: 'id' });
        database.createObjectStore('stories', { keyPath: 'id' });
      }
      if (oldVersion < 2) database.createObjectStore('covers');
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
  const database = await db();
  await Promise.all([database.delete('stories', id), database.delete('covers', id)]);
}

export async function saveCover(storyId: string, image: CoverImage): Promise<void> {
  await (await db()).put('covers', image, storyId);
}

export async function loadCover(storyId: string): Promise<CoverImage | undefined> {
  return (await db()).get('covers', storyId);
}

export async function clearLibrary(): Promise<void> {
  const database = await db();
  await Promise.all([database.clear('shelves'), database.clear('stories'), database.clear('covers')]);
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
  pageTone: 'night',
  readingDays: [],
  coverStyle: 'emoji',
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch (error) {
    // The app starts over with the defaults (and without the saved keys); the log keeps why.
    log.error('settings.load_failed', error);
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    // Storage can be unavailable in private browsing, or full; the app still works for the session.
    log.error('settings.save_failed', error);
  }
}

export function clearSettings(): void {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // Nothing to do.
  }
}
