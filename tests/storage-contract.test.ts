import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../src/lib/db';
import type { LibraryStorage } from '../src/lib/library';
import type { Shelf, Story } from '../src/lib/types';
import { memoryStorage } from './memory-storage';

/** localStorage for the node test environment. */
const local = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => local.get(key) ?? null,
  setItem: (key: string, value: string) => void local.set(key, value),
  removeItem: (key: string) => void local.delete(key),
});

const shelf = (id: string): Shelf => ({ id, targetLang: 'is', nativeLang: 'en', level: 'A1', createdAt: 0 });
const story = (id: string, title = ''): Story => ({
  id, shelfId: 'a', level: 'A1', length: 'short', topic: { kind: 'surprise' }, topicLabel: 'Surprise',
  title, summary: '', sentences: [], status: 'queued', usage: { input: 0, output: 0 }, model: 'm', createdAt: 0,
});

/**
 * The library tests run against the in-memory adapter. This contract runs against both adapters,
 * so the fake cannot quietly drift from what IndexedDB and localStorage really do.
 */
describe.each([
  ['IndexedDB + localStorage (db.ts)', () => db as LibraryStorage],
  ['in-memory fake', () => memoryStorage().storage],
])('storage contract: %s', (_name, make) => {
  let storage: LibraryStorage;
  beforeEach(async () => {
    storage = make();
    await storage.clearLibrary();
    storage.clearSettings();
  });

  it('returns what was saved', async () => {
    await storage.saveShelf(shelf('a'));
    await storage.saveStory(story('s1'));
    expect(await storage.loadLibrary()).toEqual({ shelves: [shelf('a')], stories: [story('s1')] });
  });

  it('replaces a story saved again under the same id', async () => {
    await storage.saveStory(story('s1', 'first'));
    await storage.saveStory(story('s1', 'second'));
    expect((await storage.loadLibrary()).stories).toEqual([story('s1', 'second')]);
  });

  it('removes single entries and clears everything', async () => {
    await storage.saveShelf(shelf('a'));
    await storage.saveShelf(shelf('b'));
    await storage.saveStory(story('s1'));
    await storage.saveStory(story('s2'));
    await storage.removeShelf('a');
    await storage.removeStory('s1');
    expect(await storage.loadLibrary()).toEqual({ shelves: [shelf('b')], stories: [story('s2')] });

    await storage.clearLibrary();
    expect(await storage.loadLibrary()).toEqual({ shelves: [], stories: [] });
  });

  it('keeps cover pictures apart from the stories, and removes them with their story', async () => {
    const picture = { mimeType: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) };
    await storage.saveStory(story('s1'));
    await storage.saveStory(story('s2'));
    await storage.saveCover('s1', picture);
    await storage.saveCover('s2', picture);
    expect(await storage.loadCover('s1')).toEqual(picture);
    expect((await storage.loadLibrary()).stories).toEqual([story('s1'), story('s2')]);

    await storage.removeStory('s1');
    expect(await storage.loadCover('s1')).toBeUndefined();
    await storage.clearLibrary();
    expect(await storage.loadCover('s2')).toBeUndefined();
  });

  it('keeps settings, and forgets them back to the defaults', () => {
    const defaults = storage.loadSettings();
    storage.saveSettings({ ...defaults, apiKey: 'key', textScale: 1.2 });
    expect(storage.loadSettings()).toMatchObject({ apiKey: 'key', textScale: 1.2 });

    storage.clearSettings();
    expect(storage.loadSettings()).toEqual(defaults);
  });
});

describe('settings in localStorage', () => {
  beforeEach(() => local.clear());

  it('fills in settings added after the saved copy was written', () => {
    // An install from before textScale existed.
    local.set('polyglot-storyteller.settings', JSON.stringify({ apiKey: 'key', onboarded: true }));
    expect(db.loadSettings()).toEqual({ ...db.DEFAULT_SETTINGS, apiKey: 'key', onboarded: true });
  });

  it('falls back to the defaults when the saved copy is unreadable', () => {
    local.set('polyglot-storyteller.settings', '{not json');
    expect(db.loadSettings()).toEqual(db.DEFAULT_SETTINGS);
  });
});
