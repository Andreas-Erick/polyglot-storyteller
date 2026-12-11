import { describe, expect, it } from 'vitest';
import type { AiCaller } from '../src/lib/ai/caller';
import { StoryError } from '../src/lib/ai/caller';
import { createLibrary, recoverInterrupted, storiesWithoutCover, type LibraryDeps, type LibraryStorage, type TabSync, type SyncMessage } from '../src/lib/library';
import { dayKey } from '../src/lib/streak';
import type { Shelf, Story } from '../src/lib/types';
import { defaultQuiz, fakeAi, fakeProviders } from './fake-model';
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

function library(storage: LibraryStorage, ai: AiCaller, concurrency = 2, sync?: TabSync, drawCover?: LibraryDeps['drawCover']) {
  const models: string[] = [];
  const connections: { provider: string; key: string; model: string }[] = [];
  const lib = createLibrary({
    storage,
    concurrency,
    sync,
    drawCover,
    providers: fakeProviders(async (provider, key, model) => {
      models.push(model);
      connections.push({ provider, key, model });
      return ai;
    }),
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
    const firstRead = mem.stories.get(first.id)!.readAt;
    // Reaching the end counts today toward the reading streak, once, and the setting is saved.
    expect(lib.getState().settings.readingDays).toEqual([dayKey(Date.now())]);
    expect(mem.storage.loadSettings().readingDays).toEqual([dayKey(Date.now())]);

    // Completed keeps when it was first read; reaching the end again changes nothing.
    lib.getState().setReading(first.id, 'completed');
    lib.getState().markRead(first.id);
    expect(mem.stories.get(first.id)).toMatchObject({ readAt: firstRead, completedAt: expect.any(Number) });
    expect(lib.getState().settings.readingDays).toHaveLength(1);
    // Stepping back forgets the later mark.
    lib.getState().setReading(first.id, 'read');
    expect(mem.stories.get(first.id)).toMatchObject({ readAt: firstRead, completedAt: undefined });
    lib.getState().setReading(first.id, 'new');
    expect(mem.stories.get(first.id)).toMatchObject({ readAt: undefined, completedAt: undefined });
    // A story straight to completed is read as well.
    const second = all(lib)[1];
    lib.getState().setReading(second.id, 'completed');
    expect(mem.stories.get(second.id)!.readAt).toBeTypeOf('number');

    await lib.getState().eraseEverything();
    expect(lib.getState().shelves).toEqual([]);
    expect(lib.getState().stories).toEqual({});
    expect(lib.getState().settings).toEqual(DEFAULTS);
    expect(mem.stories.size + mem.shelves.size).toBe(0);
  });

  it('writes questions about a finished story, counts what they cost, and keeps old ones if new ones fail', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    let fail = false;
    const { ai, quizCalls } = fakeAi({
      quiz: () => {
        if (fail) throw new Error('boom');
        return defaultQuiz();
      },
    });
    const { lib } = library(mem.storage, ai);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'ready'));
    const story = all(lib)[0];
    const usageBefore = story.usage.input;

    lib.getState().makeQuiz(story.id);
    expect(lib.getState().stories[story.id].quiz?.state).toBe('making');
    await until(() => lib.getState().stories[story.id].quiz?.state === 'ready');
    const saved = mem.stories.get(story.id)!;
    expect(saved.quiz!.questions[0]).toEqual({
      question: 'Hvað drekkur Anna?',
      questionTranslation: 'Was trinkt Anna?',
      answer: 'Hún drekkur kaffi.',
      answerTranslation: 'Kaffee.',
    });
    expect(saved.usage.input).toBe(usageBefore + 10);
    expect(quizCalls.count).toBe(1);

    fail = true;
    lib.getState().makeQuiz(story.id);
    await until(() => lib.getState().stories[story.id].quiz?.state === 'failed');
    expect(lib.getState().stories[story.id].quiz!.questions).toHaveLength(2);
  });

  it('asks for a key instead of writing questions without one', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const { ai, quizCalls } = fakeAi({});
    const { lib } = library(mem.storage, ai);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'ready'));
    lib.getState().updateSettings({ apiKey: '' });
    const story = all(lib)[0];
    lib.getState().makeQuiz(story.id);
    expect(lib.getState().stories[story.id].quiz).toMatchObject({ state: 'failed', error: expect.stringContaining('API key') });
    expect(quizCalls.count).toBe(0);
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

describe('cover pictures', () => {
  const picture = { mimeType: 'image/png', bytes: new Uint8Array([1, 2, 3]) };

  /** A picture painter that records what it was asked and answers with `answer`. */
  function painter(answer: () => Promise<typeof picture> = async () => picture) {
    const calls: { key: string; prompt: string }[] = [];
    const drawCover: LibraryDeps['drawCover'] = async (key, prompt) => {
      calls.push({ key, prompt });
      return answer();
    };
    return { drawCover, calls };
  }

  it('paints each new story with the Gemini key, even when Claude writes, and keeps the picture apart', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'claude-key', geminiKey: 'gemini-key', coverStyle: 'image' } });
    const paint = painter();
    const { lib } = library(mem.storage, fakeAi({}).ai, 2, undefined, paint.drawCover);
    await lib.getState().init();

    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => all(lib).every((s) => s.status === 'ready' && s.cover?.state === 'ready'));
    expect(paint.calls).toHaveLength(3);
    expect(paint.calls.every((c) => c.key === 'gemini-key' && c.prompt.includes('"Kaffi"'))).toBe(true);
    expect(mem.covers.size).toBe(3);
    // The stored story does not carry the image.
    expect(JSON.stringify([...mem.stories.values()])).not.toContain('bytes');
  });

  it('paints nothing with emoji covers, or without a Gemini key', async () => {
    for (const settings of [{ apiKey: 'k', geminiKey: 'g', coverStyle: 'emoji' as const }, { apiKey: 'k', coverStyle: 'image' as const }]) {
      const mem = memoryStorage({ settings });
      const paint = painter();
      const { lib } = library(mem.storage, fakeAi({}).ai, 2, undefined, paint.drawCover);
      await lib.getState().init();
      lib.getState().createShelf('is', 'en', 'A1');
      await until(() => all(lib).every((s) => s.status === 'ready'));
      lib.getState().drawMissingCovers();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(paint.calls).toHaveLength(0);
      expect(all(lib).every((s) => s.cover === undefined)).toBe(true);
    }
  });

  it('a failed picture never stops the story, and can be painted again later', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'k', geminiKey: 'g', coverStyle: 'image' } });
    let refuse = true;
    const paint = painter(async () => {
      if (refuse) throw new Error('quota');
      return picture;
    });
    const { lib } = library(mem.storage, fakeAi({}).ai, 1, undefined, paint.drawCover);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');

    await until(() => all(lib).every((s) => s.status === 'ready' && s.cover?.state === 'failed'));
    expect(all(lib)[0].cover?.error).toBeTruthy();
    expect(storiesWithoutCover(lib.getState().stories)).toHaveLength(3);

    refuse = false;
    lib.getState().drawMissingCovers();
    await until(() => all(lib).every((s) => s.cover?.state === 'ready'));
    expect(storiesWithoutCover(lib.getState().stories)).toHaveLength(0);
  });

  it('deleting a story stops its picture and removes it', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'k', geminiKey: 'g', coverStyle: 'image' } });
    const release: (() => void)[] = [];
    const paint = painter(() => new Promise((resolve) => release.push(() => resolve(picture))));
    const { lib } = library(mem.storage, fakeAi({}).ai, 2, undefined, paint.drawCover);
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');

    await until(() => all(lib).some((s) => s.cover?.state === 'drawing'));
    const painting = all(lib).find((s) => s.cover?.state === 'drawing')!;
    lib.getState().deleteStory(painting.id);
    release.splice(0).forEach((go) => go());

    await until(() => all(lib).every((s) => s.status === 'ready' && s.cover?.state === 'ready'), () => release.splice(0).forEach((go) => go()));
    expect(mem.covers.has(painting.id)).toBe(false);
    expect(lib.getState().stories[painting.id]).toBeUndefined();
  });
});

describe('library and the providers', () => {
  it('checks a key with its provider, against the selected model or the provider default, before saving it', async () => {
    const mem = memoryStorage({ settings: { model: 'claude-opus-5-5' } });
    const checked: string[] = [];
    const lib = createLibrary({
      storage: mem.storage,
      providers: fakeProviders(async () => fakeAi({}).ai, {
        claude: { verify: async (key, model) => void checked.push(`claude:${key}:${model}`) },
        gemini: {
          verify: async (key, model) => {
            checked.push(`gemini:${key}:${model}`);
            if (key === 'bad') throw new StoryError('auth', 'The Gemini API key was rejected.');
          },
        },
      }),
    });
    await lib.getState().init();

    await lib.getState().saveApiKey('claude', '  sk-claude  ');
    await lib.getState().saveApiKey('gemini', 'g-key');
    await expect(lib.getState().saveApiKey('gemini', 'bad')).rejects.toThrow(/rejected/);
    await expect(lib.getState().saveApiKey('claude', '   ')).rejects.toThrow(/Paste/);

    expect(checked).toEqual(['claude:sk-claude:claude-opus-5-5', 'gemini:g-key:gemini-4-carbon', 'gemini:bad:gemini-4-carbon']);
    expect(lib.getState().settings).toMatchObject({ apiKey: 'sk-claude', geminiKey: 'g-key' });
    expect(mem.storage.loadSettings()).toMatchObject({ apiKey: 'sk-claude', geminiKey: 'g-key' });
  });

  it('keeps the models a provider reports, and counts the new ones and the ones no longer offered', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'k' } });
    const lib = createLibrary({
      storage: mem.storage,
      providers: fakeProviders(async () => fakeAi({}).ai, {
        claude: { listModels: async () => [{ id: 'claude-opus-5-5', label: 'Opus' }, { id: 'claude-next', label: 'Next' }] },
      }),
    });
    await lib.getState().init();

    // Every catalogue model but Opus is no longer reported; one model is new.
    const result = await lib.getState().refreshModels('claude');
    expect(result).toEqual({ added: 1, gone: 3 });
    expect(lib.getState().settings.remoteModels.claude?.map((m) => m.id)).toEqual(['claude-opus-5-5', 'claude-next']);
    // Asked again, nothing is new.
    expect(await lib.getState().refreshModels('claude')).toEqual({ added: 0, gone: 3 });
    await expect(lib.getState().refreshModels('gemini')).rejects.toThrow(/Add a Gemini key/);
  });
});

describe('recovering work interrupted by closing the app', () => {
  const base: Omit<Story, 'status'> = { id: 's', shelfId: 'x', level: 'A1', length: 'short', topic: { kind: 'surprise' }, topicLabel: 'Surprise', title: 'T', summary: '', sentences: [], usage: { input: 0, output: 0 }, model: 'm', createdAt: 0 };
  const question = { question: 'Q', questionTranslation: 'Q', answer: 'A', answerTranslation: 'A' };

  it('stops a story being made, forgets a picture being drawn and rolls questions back', () => {
    expect(recoverInterrupted({ ...base, status: 'glossing', progress: 0.5 })).toMatchObject({ status: 'failed', progress: undefined, error: expect.stringMatching(/Resume/) });
    expect(recoverInterrupted({ ...base, status: 'ready', cover: { state: 'drawing' } }).cover).toBeUndefined();
    expect(recoverInterrupted({ ...base, status: 'ready', quiz: { state: 'making', questions: [question] } }).quiz).toEqual({ state: 'ready', questions: [question] });
    expect(recoverInterrupted({ ...base, status: 'ready', quiz: { state: 'making', questions: [] } }).quiz).toBeUndefined();
  });

  it('leaves a story with nothing under way as the same object', () => {
    const story: Story = { ...base, status: 'ready', cover: { state: 'ready' } };
    expect(recoverInterrupted(story)).toBe(story);
  });
});
