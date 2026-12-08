import { describe, expect, it } from 'vitest';
import type { AiCaller } from '../src/lib/ai/caller';
import { createLibrary, type LibraryStorage, type TabSync, type SyncMessage } from '../src/lib/library';
import type { Shelf, Story } from '../src/lib/types';
import { fakeAi } from './fake-model';
import { DEFAULTS, memoryStorage } from './memory-storage';

/** The fake model, but every call waits until the test releases it, so the test can see what runs at once. */
function heldModel() {
  const { ai } = fakeAi({});
  const waiting: (() => void)[] = [];
  let active = 0;
  let peak = 0;
  const held: AiCaller = async (request) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>((resolve) => waiting.push(resolve));
    active--;
    return ai(request);
  };
  return {
    ai: held,
    releaseAll: () => waiting.splice(0).forEach((resolve) => resolve()),
    held: () => waiting.length,
    peak: () => peak,
  };
}

async function until(condition: () => boolean, onTick: () => void = () => {}) {
  for (let i = 0; i < 500; i++) {
    if (condition()) return;
    onTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('condition was never met');
}

function library(storage: LibraryStorage, ai: AiCaller, concurrency = 2, sync?: TabSync) {
  const models: string[] = [];
  const connections: { provider: string; key: string; model: string }[] = [];
  const lib = createLibrary({
    storage,
    concurrency,
    sync,
    connect: async (provider, key, model) => {
      models.push(model);
      connections.push({ provider, key, model });
      return ai;
    },
  });
  return { lib, models, connections };
}

const all = (lib: ReturnType<typeof library>['lib']) => Object.values(lib.getState().stories);

describe('library', () => {
  it('starts a new shelf with three stories, making at most two at once', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const model = heldModel();
    const { lib } = library(mem.storage, model.ai);
    await lib.getState().init();

    lib.getState().createShelf('is', 'en', 'A1');
    expect(all(lib)).toHaveLength(3);

    await until(() => all(lib).every((s) => s.status === 'ready'), model.releaseAll);
    expect(model.peak()).toBe(2);
    expect([...mem.stories.values()].every((s) => s.status === 'ready')).toBe(true);
  });

  it('fails stories with a clear message when there is no API key', async () => {
    const mem = memoryStorage();
    const { lib } = library(mem.storage, fakeAi({}).ai);
    await lib.getState().init();

    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'failed'));
    expect(all(lib)[0].error).toMatch(/API key/);
  });

  it('never brings back a story that was deleted while it was being made', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const model = heldModel();
    const { lib } = library(mem.storage, model.ai, 1);
    await lib.getState().init();
    const shelf = lib.getState().createShelf('is', 'en', 'A1');

    await until(() => model.held() === 1);
    const running = all(lib).find((s) => s.status === 'writing')!;
    lib.getState().deleteStory(running.id);

    await until(() => all(lib).every((s) => s.status === 'ready'), model.releaseAll);
    expect(lib.getState().stories[running.id]).toBeUndefined();
    expect(mem.stories.has(running.id)).toBe(false);
    expect(all(lib).filter((s) => s.shelfId === shelf.id)).toHaveLength(2);
  });

  it('marks stories interrupted by closing the app as stopped, and resumes them with the current model', async () => {
    const shelf: Shelf = { id: 'shelf', targetLang: 'is', nativeLang: 'en', level: 'A1', createdAt: 0 };
    const interrupted: Story = {
      id: 'story', shelfId: 'shelf', level: 'A1', length: 'short', topic: { kind: 'surprise' }, topicLabel: 'Surprise',
      title: '', summary: '', sentences: [], status: 'glossing', progress: 0.5, usage: { input: 0, output: 0 },
      model: 'old-model', createdAt: 0,
    };
    const mem = memoryStorage({ settings: { apiKey: 'key', model: 'model-b' }, shelves: [shelf], stories: [interrupted] });
    const { lib, models } = library(mem.storage, fakeAi({}).ai);
    await lib.getState().init();

    const loaded = lib.getState().stories.story;
    expect(loaded).toMatchObject({ status: 'failed', progress: undefined });
    expect(loaded.error).toMatch(/Resume/);
    expect(mem.stories.get('story')!.status).toBe('failed');

    lib.getState().resumeStory('story');
    await until(() => lib.getState().stories.story.status === 'ready');
    expect(models).toEqual(['model-b']);
    expect(lib.getState().stories.story.model).toBe('model-b');
  });

  it('deleting a shelf cancels and removes all of its stories', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const model = heldModel();
    const { lib } = library(mem.storage, model.ai);
    await lib.getState().init();
    const shelf = lib.getState().createShelf('is', 'en', 'A1');
    await until(() => model.held() === 2);

    lib.getState().deleteShelf(shelf.id);
    model.releaseAll();
    await until(() => mem.stories.size === 0 && model.held() === 0, model.releaseAll);
    expect(all(lib)).toHaveLength(0);
    expect(mem.shelves.size).toBe(0);
  });

  it('makes a story with the key of the provider that runs the selected model', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'claude-key', geminiKey: 'gemini-key', model: 'gemini-4-carbon' } });
    const { lib, connections } = library(mem.storage, fakeAi({}).ai, 1);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'ready'));
    expect(new Set(connections.map((c) => `${c.provider}:${c.key}:${c.model}`))).toEqual(new Set(['gemini:gemini-key:gemini-4-carbon']));
  });

  it('asks for the key of the provider that is missing one', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'claude-key', model: 'gemini-4-carbon' } });
    const { lib } = library(mem.storage, fakeAi({}).ai);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'failed'));
    expect(all(lib)[0].error).toBe('Add your Gemini API key in Settings, then resume.');
  });

  it('erasing never lets a reply that arrives during the erase bring a story back', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const model = heldModel();
    const { lib } = library(mem.storage, model.ai, 1);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => model.held() === 1);

    // Clearing storage takes a moment; a reply lands in the middle of it.
    const clear = mem.storage.clearLibrary;
    mem.storage.clearLibrary = async () => {
      await clear();
      model.releaseAll();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    await lib.getState().eraseEverything();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(lib.getState().stories).toEqual({});
    expect(mem.stories.size).toBe(0);
  });

  it('remembers what was read, and erasing clears the library and the settings', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key', interests: ['chess'] } });
    const { lib } = library(mem.storage, fakeAi({}).ai);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'ready'));

    const first = all(lib)[0];
    lib.getState().markRead(first.id);
    expect(mem.stories.get(first.id)!.readAt).toBeTypeOf('number');

    await lib.getState().eraseEverything();
    expect(lib.getState().shelves).toEqual([]);
    expect(lib.getState().stories).toEqual({});
    expect(lib.getState().settings).toEqual(DEFAULTS);
    expect(mem.stories.size + mem.shelves.size).toBe(0);
  });
});

/** Two tabs of the app: one message bus (BroadcastChannel) and one set of locks (Web Locks) shared between them. */
function tabs() {
  const listeners = new Set<(m: SyncMessage) => void>();
  const held = new Set<string>();
  const tab = (): TabSync => {
    let mine: ((m: SyncMessage) => void) | undefined;
    return {
      // Like BroadcastChannel: every other tab hears it, the sender does not.
      publish: (message) => listeners.forEach((l) => l !== mine && l(structuredClone(message))),
      subscribe: (listener) => void listeners.add((mine = listener)),
      making: async (id, task) => {
        held.add(id);
        try {
          return await task();
        } finally {
          held.delete(id);
        }
      },
      beingMadeElsewhere: async () => new Set(held),
    };
  };
  return { tab };
}

describe('library in two tabs', () => {
  it('shows a story another tab is making, as it progresses and when it is ready', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const bus = tabs();
    const model = heldModel();
    const a = library(mem.storage, model.ai, 1, bus.tab()).lib;
    const b = library(mem.storage, fakeAi({}).ai, 1, bus.tab()).lib;
    await a.getState().init();
    await b.getState().init();

    const shelf = a.getState().createShelf('is', 'en', 'A1');
    expect(b.getState().shelves.map((s) => s.id)).toEqual([shelf.id]);
    await until(() => model.held() === 1);
    expect(Object.values(b.getState().stories).some((s) => s.status === 'writing')).toBe(true);

    await until(() => Object.values(a.getState().stories).every((s) => s.status === 'ready'), model.releaseAll);
    await until(() => Object.values(b.getState().stories).every((s) => s.status === 'ready'));
  });

  it('does not mark a story stopped when another tab is still making it', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const bus = tabs();
    const model = heldModel();
    const a = library(mem.storage, model.ai, 1, bus.tab()).lib;
    await a.getState().init();
    a.getState().createShelf('is', 'en', 'A1');
    await until(() => model.held() === 1);
    const running = Object.values(a.getState().stories).find((s) => s.status === 'writing')!;

    // A second tab opens now.
    const b = library(mem.storage, fakeAi({}).ai, 1, bus.tab()).lib;
    await b.getState().init();
    expect(b.getState().stories[running.id].status).toBe('writing');
    expect(mem.stories.get(running.id)!.status).not.toBe('failed');
    model.releaseAll();
  });

  it('a key saved in one tab is not overwritten by a later change in another', async () => {
    const mem = memoryStorage({ settings: { apiKey: '' } });
    const bus = tabs();
    const a = library(mem.storage, fakeAi({}).ai, 1, bus.tab()).lib;
    const b = library(mem.storage, fakeAi({}).ai, 1, bus.tab()).lib;
    a.getState().updateSettings({ apiKey: 'new-key' });
    b.getState().updateSettings({ textScale: 1.2 });
    expect(mem.storage.loadSettings()).toMatchObject({ apiKey: 'new-key', textScale: 1.2 });
  });

  it('deleting a story in one tab cancels it in the tab that is making it', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const bus = tabs();
    const model = heldModel();
    const a = library(mem.storage, model.ai, 1, bus.tab()).lib;
    const b = library(mem.storage, fakeAi({}).ai, 1, bus.tab()).lib;
    await a.getState().init();
    await b.getState().init();
    a.getState().createShelf('is', 'en', 'A1');
    await until(() => model.held() === 1);
    const running = Object.values(b.getState().stories).find((s) => s.status === 'writing')!;

    b.getState().deleteStory(running.id);
    await until(() => Object.values(a.getState().stories).every((s) => s.status === 'ready'), model.releaseAll);
    expect(a.getState().stories[running.id]).toBeUndefined();
    expect(mem.stories.has(running.id)).toBe(false);
  });
});
