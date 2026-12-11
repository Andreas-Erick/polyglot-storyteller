import { addReadingDay, dayKey } from './streak';
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { asStoryError, StoryError, type AiCaller } from './ai/caller';
import type { ProviderApi } from './ai/providers';
import { KEY_FIELD, keyOf, modelChoices, PROVIDERS, providerOf, starterTopics, topicLabel, type Provider } from './catalog';
import { clearLog, log, serializeError, type LogFields } from './log';
import { IN_PROGRESS, otherStoriesOnShelf } from './status';
import type { CoverImage, Level, Reading, Settings, Shelf, Story, StoryLength, TopicSpec } from './types';

/**
 * The library: shelves, stories and settings, and the queue that makes stories.
 *
 * Rules kept here, so no screen has to know them:
 * - at most `concurrency` stories are made at once; the rest wait in order;
 * - deleting a story cancels it, and a story deleted while it was being made never comes back;
 * - a story that was being made when the app closed is marked stopped on load, and resumes where it stopped;
 * - resuming uses the model selected now;
 * - with pictures on, a story's cover is drawn once it has a title, one picture at a time, beside the story; a picture
 *   that fails never stops the story;
 * - with the app open in several tabs, every change reaches the others, and a story another tab is still making is
 *   left to that tab (never marked stopped, never made twice).
 */

/** Where the library and the settings are kept. The app uses IndexedDB and localStorage (db.ts); tests use memory. */
export interface LibraryStorage {
  loadLibrary(): Promise<{ shelves: Shelf[]; stories: Story[] }>;
  saveShelf(shelf: Shelf): Promise<void>;
  removeShelf(id: string): Promise<void>;
  saveStory(story: Story): Promise<void>;
  /** Also removes the story's cover picture. */
  removeStory(id: string): Promise<void>;
  saveCover(storyId: string, image: CoverImage): Promise<void>;
  loadCover(storyId: string): Promise<CoverImage | undefined>;
  /** Also removes every cover picture. */
  clearLibrary(): Promise<void>;
  /** Returns the defaults when nothing is saved. */
  loadSettings(): Settings;
  saveSettings(settings: Settings): void;
  clearSettings(): void;
}

/** A change one tab tells the others about. */
export type SyncMessage =
  | { type: 'story'; story: Story }
  | { type: 'story-deleted'; id: string }
  | { type: 'shelf'; shelf: Shelf }
  | { type: 'shelf-deleted'; id: string }
  | { type: 'settings'; settings: Settings }
  | { type: 'erased' };

/**
 * How tabs of the app on one device keep in step. The app uses BroadcastChannel and the Web Locks API (tabs.ts);
 * tests use an in-memory bus. Without it (the default) the library behaves as the only tab.
 */
export interface TabSync {
  /** Tells every other tab. */
  publish(message: SyncMessage): void;
  subscribe(listener: (message: SyncMessage) => void): void;
  /** Runs the task while holding a lock on the story that other tabs can see. */
  making<T>(storyId: string, task: () => Promise<T>): Promise<T>;
  /** Stories that another tab is making right now. */
  beingMadeElsewhere(): Promise<Set<string>>;
}

const ALONE: TabSync = {
  publish: () => {},
  subscribe: () => {},
  making: (_id, task) => task(),
  beingMadeElsewhere: async () => new Set(),
};

export interface LibraryDeps {
  storage: LibraryStorage;
  /**
   * What the library can do with each provider: connect a model caller, check a key, list its models. The app passes
   * the registry in ai/providers.ts, which loads a provider's code only when it is first used; tests pass fakes.
   */
  providers: Record<Provider, ProviderApi>;
  /** Draws a cover picture with a Gemini key. Without it, covers never get pictures. */
  drawCover?: (geminiKey: string, prompt: string, signal: AbortSignal) => Promise<CoverImage>;
  /** Stories made at the same time. Kept low to stay inside API rate limits. */
  concurrency?: number;
  sync?: TabSync;
}

export interface LibraryState {
  ready: boolean;
  settings: Settings;
  shelves: Shelf[];
  stories: Record<string, Story>;

  init: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => void;
  createShelf: (targetLang: string, nativeLang: string, level: Level) => Shelf;
  setShelfLevel: (shelfId: string, level: Level) => void;
  deleteShelf: (shelfId: string) => void;
  requestStory: (shelfId: string, options: { level: Level; length: StoryLength; topic: TopicSpec }) => string | null;
  resumeStory: (storyId: string) => void;
  deleteStory: (storyId: string) => void;
  /** Called when the reader reaches the end of a story: marks it read (unless it already is) and counts today toward the streak. */
  markRead: (storyId: string) => void;
  /** Sets where the reader stands with a finished story, as they chose it. */
  setReading: (storyId: string, reading: Reading) => void;
  /** Writes comprehension questions for a finished story with the selected model, replacing any it had. */
  makeQuiz: (storyId: string) => void;
  /** Checks the key with the provider and saves it. Rejects with a StoryError written for the reader when it does not work. */
  saveApiKey: (provider: Provider, key: string) => Promise<void>;
  /**
   * Asks the provider which models the saved key can use now and keeps the list, so new models can be picked and
   * retired ones are marked. Resolves with how many models are new and how many are no longer offered.
   */
  refreshModels: (provider: Provider) => Promise<{ added: number; gone: number }>;
  /** Draws pictures for finished stories that have none (or whose picture failed), one at a time. */
  drawMissingCovers: () => void;
  loadCover: (storyId: string) => Promise<CoverImage | undefined>;
  eraseEverything: () => Promise<void>;
}

/** Finished stories that could get a picture: written, and without one that is drawn or being drawn. */
export function storiesWithoutCover(stories: Record<string, Story>): Story[] {
  return Object.values(stories).filter((s) => s.status === 'ready' && s.title && s.cover?.state !== 'ready' && s.cover?.state !== 'drawing');
}

export type Library = UseBoundStore<StoreApi<LibraryState>>;

/** Failures that come from the reader's setup or the provider's limits, not from a bug: logged as warnings. */
const EXPECTED_FAILURES = new Set<StoryError['kind']>(['auth', 'rate', 'network', 'refusal', 'setup']);

function logFailure(event: string, failure: StoryError, fields: LogFields): void {
  if (EXPECTED_FAILURES.has(failure.kind)) log.warn(event, { ...fields, err: serializeError(failure) });
  else log.error(event, failure, fields);
}

function newId(): string {
  // randomUUID only exists on https and localhost; the app may also be opened over plain http on a home network.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Background work kept per story: jobs wait in the order they were added, at most `limit` run at once, and each
 * gets an AbortSignal. Cancelling a story aborts its running job and drops its waiting ones, so every kind of work
 * (making a story, drawing its cover, writing its questions) is cancelled the same way.
 */
interface Jobs {
  add(storyId: string, run: (signal: AbortSignal) => Promise<void>): void;
  /** True while a job for the story waits or runs. */
  has(storyId: string): boolean;
  running(storyId: string): boolean;
  cancel(storyId: string): void;
  cancelAll(): void;
}

function jobs(limit = Number.POSITIVE_INFINITY): Jobs {
  const waiting: { storyId: string; run: (signal: AbortSignal) => Promise<void> }[] = [];
  const active = new Map<string, AbortController>();
  let count = 0;
  const pump = () => {
    while (count < limit && waiting.length > 0) {
      const { storyId, run } = waiting.shift()!;
      const controller = new AbortController();
      active.set(storyId, controller);
      count++;
      // A job reports its own failures; the runner only keeps count. An aborted job still holds its place until it
      // has stopped, so the limit is never exceeded.
      void run(controller.signal)
        .catch((error: unknown) => log.error('job.unhandled', error, { storyId }))
        .finally(() => {
          count--;
          if (active.get(storyId) === controller) active.delete(storyId);
          pump();
        });
    }
  };
  return {
    add(storyId, run) {
      waiting.push({ storyId, run });
      pump();
    },
    has: (storyId) => active.has(storyId) || waiting.some((job) => job.storyId === storyId),
    running: (storyId) => active.has(storyId),
    cancel(storyId) {
      active.get(storyId)?.abort();
      for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].storyId === storyId) waiting.splice(i, 1);
    },
    cancelAll() {
      waiting.length = 0;
      for (const controller of active.values()) controller.abort();
    },
  };
}

/**
 * A story as it should be after the app closed while work on it was under way: the story is marked stopped (it
 * resumes where it left off), its picture is forgotten (Settings offers to draw it again), and its questions go back
 * to the ones it had (the reader can ask again). Returns the same object when nothing was under way.
 */
export function recoverInterrupted(story: Story): Story {
  let recovered = story;
  if (IN_PROGRESS.has(recovered.status)) {
    recovered = { ...recovered, status: 'failed', progress: undefined, error: 'Stopped before it was finished. Resume to continue where it left off.' };
  }
  if (recovered.cover?.state === 'drawing') recovered = { ...recovered, cover: undefined };
  if (recovered.quiz?.state === 'making') {
    const { questions } = recovered.quiz;
    recovered = { ...recovered, quiz: questions.length > 0 ? { state: 'ready', questions } : undefined };
  }
  return recovered;
}

export function createLibrary({ storage, providers, drawCover, concurrency = 2, sync = ALONE }: LibraryDeps): Library {
  // The queues belong to this library, not to the module, so each library (and each test) has its own.
  const making = jobs(concurrency);
  // Cover pictures are drawn one at a time, beside the stories.
  const covers = jobs(1);
  const quizzes = jobs();
  const allJobs = [making, covers, quizzes];

  return create<LibraryState>((set, get) => {
    /** Runs a storage write without waiting for it. A write that fails is logged: the change then lives in memory only. */
    const persist = (op: string, id: string, write: Promise<void>) => {
      void write.catch((error: unknown) => log.error('storage.write_failed', error, { op, id }));
    };

    const putStory = (update: Story) => {
      const current = get().stories[update.id];
      // A story deleted while it was being made must not come back.
      if (!current) return;
      // The pipeline knows nothing of the cover, which is drawn beside it: keep the library's.
      const story = update.cover === undefined && current.cover ? { ...update, cover: current.cover } : update;
      set((state) => ({ stories: { ...state.stories, [story.id]: story } }));
      persist('saveStory', story.id, storage.saveStory(story));
      sync.publish({ type: 'story', story });
    };

    const picturesOn = () => {
      const { coverStyle, geminiKey } = get().settings;
      return Boolean(drawCover) && coverStyle === 'image' && geminiKey !== '';
    };

    /** Why a model cannot be used now, as an error for the reader: its provider's key is missing. */
    const missingKey = (model: string, then: string): StoryError | undefined => {
      const provider = providerOf(model);
      if (keyOf(get().settings, provider)) return undefined;
      return new StoryError('setup', `Add your ${PROVIDERS[provider].name} API key in Settings, then ${then}.`);
    };

    /** The model caller for a model, with the key of the provider that runs it. */
    const callerFor = async (model: string, then: string): Promise<AiCaller> => {
      const missing = missingKey(model, then);
      if (missing) throw missing;
      const provider = providerOf(model);
      return providers[provider].connect(keyOf(get().settings, provider), model);
    };

    const drawOne = async (storyId: string, signal: AbortSignal) => {
      const { settings, stories, shelves } = get();
      const story = stories[storyId];
      const shelf = shelves.find((s) => s.id === story?.shelfId);
      if (!drawCover || !story || !shelf || !story.title || story.cover?.state === 'ready' || !picturesOn()) return;
      putStory({ ...story, cover: { state: 'drawing' } });
      const finish = (cover: Story['cover']) => {
        const latest = get().stories[storyId];
        if (latest) putStory({ ...latest, cover });
      };
      try {
        const { coverPrompt } = await import('./ai/prompts');
        const image = await drawCover(settings.geminiKey, coverPrompt(story, shelf), signal);
        if (signal.aborted || !get().stories[storyId]) return;
        await storage.saveCover(storyId, image);
        finish({ state: 'ready' });
      } catch (error) {
        const failure = asStoryError(error);
        if (failure.kind === 'aborted' || signal.aborted) return;
        logFailure('cover.failed', failure, { storyId });
        finish({ state: 'failed', error: failure.message });
      }
    };

    const requestCover = (storyId: string) => {
      if (!covers.has(storyId)) covers.add(storyId, (signal) => drawOne(storyId, signal));
    };

    /** Removes a story from this tab: cancels everything under way for it here, waiting or running. */
    const forgetStory = (storyId: string) => {
      for (const queue of allJobs) queue.cancel(storyId);
      set((state) => {
        const stories = { ...state.stories };
        delete stories[storyId];
        return { stories };
      });
    };

    const make = async (storyId: string, signal: AbortSignal) => {
      const { shelves, stories } = get();
      const story = stories[storyId];
      const shelf = shelves.find((s) => s.id === story?.shelfId);
      if (!story || !shelf) return;
      const started = Date.now();
      try {
        // Other tabs see the lock, so they leave this story alone while it is being made here.
        await sync.making(story.id, async () => {
          // Loaded on demand so the pipeline and the provider's code stay out of the first page load.
          const { runPipeline } = await import('./ai/pipeline');
          await runPipeline(story, {
            shelf,
            existing: otherStoriesOnShelf(stories, story),
            ai: await callerFor(story.model, 'resume'),
            onUpdate: (update) => {
              putStory(update);
              // Once the story has a title there is something to draw. Only once: a failed picture waits for Settings.
              if (update.title && !get().stories[update.id]?.cover && picturesOn()) requestCover(update.id);
            },
            signal,
          });
        });
        const done = get().stories[story.id];
        if (done) {
          // One line per finished story, with what it cost and how the checks went.
          log.info('story.finished', {
            storyId: story.id,
            model: story.model,
            level: story.level,
            durationMs: Date.now() - started,
            sentences: done.sentences.length,
            inputTokens: done.usage.input,
            outputTokens: done.usage.output,
            proofRounds: done.review?.rounds,
            proofFixes: done.review?.issues.length,
            confidence: done.review?.confidence,
            glossFixes: done.glossReport?.corrections,
          });
        }
      } catch (error) {
        const failure = asStoryError(error);
        if (failure.kind === 'aborted') return;
        // Keep whatever stages were finished; resuming continues from there.
        const latest = get().stories[story.id];
        logFailure('story.failed', failure, {
          storyId: story.id,
          model: story.model,
          stage: latest?.status,
          durationMs: Date.now() - started,
        });
        if (latest) putStory({ ...latest, status: 'failed', progress: undefined, error: failure.message });
      }
    };

    const enqueue = (story: Story) => {
      set((state) => ({ stories: { ...state.stories, [story.id]: story } }));
      persist('saveStory', story.id, storage.saveStory(story));
      sync.publish({ type: 'story', story });
      making.add(story.id, (signal) => make(story.id, signal));
    };

    // What the other tabs change, this tab shows. Their changes are already saved, so nothing is saved again here.
    sync.subscribe((message) => {
      switch (message.type) {
        case 'story':
          // This tab's own copy is the true one for a story it is making.
          if (!making.running(message.story.id)) set((state) => ({ stories: { ...state.stories, [message.story.id]: message.story } }));
          break;
        case 'story-deleted':
          forgetStory(message.id);
          break;
        case 'shelf':
          set((state) => ({
            shelves: state.shelves.some((s) => s.id === message.shelf.id)
              ? state.shelves.map((s) => (s.id === message.shelf.id ? message.shelf : s))
              : [...state.shelves, message.shelf],
          }));
          break;
        case 'shelf-deleted':
          set((state) => ({ shelves: state.shelves.filter((s) => s.id !== message.id) }));
          break;
        case 'settings':
          set({ settings: message.settings });
          break;
        case 'erased':
          for (const queue of allJobs) queue.cancelAll();
          set({ shelves: [], stories: {}, settings: storage.loadSettings() });
          break;
      }
    });

    return {
      ready: false,
      settings: storage.loadSettings(),
      shelves: [],
      stories: {},

      init: async () => {
        let shelves: Shelf[] = [];
        let list: Story[] = [];
        try {
          ({ shelves, stories: list } = await storage.loadLibrary());
        } catch (error) {
          // IndexedDB can be blocked (private mode). The app runs with an empty library; the log says why.
          log.error('storage.load_failed', error);
        }
        const elsewhere = await sync.beingMadeElsewhere();
        const stories: Record<string, Story> = {};
        for (const loaded of list) {
          // Work another tab is still doing on a story is left to that tab.
          const story = elsewhere.has(loaded.id) ? loaded : recoverInterrupted(loaded);
          if (story !== loaded) persist('saveStory', story.id, storage.saveStory(story));
          stories[story.id] = story;
        }
        set({ shelves: [...shelves].sort((a, b) => a.createdAt - b.createdAt), stories, ready: true });
        // Ask the browser not to evict the library when storage runs low.
        if (typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => undefined);
      },

      updateSettings: (patch) => {
        const settings = { ...get().settings, ...patch };
        set({ settings });
        storage.saveSettings(settings);
        // Otherwise another tab would later save its older copy over this change.
        sync.publish({ type: 'settings', settings });
      },

      createShelf: (targetLang, nativeLang, level) => {
        const shelf: Shelf = { id: newId(), targetLang, nativeLang, level, createdAt: Date.now() };
        set((state) => ({ shelves: [...state.shelves, shelf] }));
        persist('saveShelf', shelf.id, storage.saveShelf(shelf));
        sync.publish({ type: 'shelf', shelf });
        for (const topic of starterTopics(level, get().settings.interests)) {
          get().requestStory(shelf.id, { level, length: 'short', topic });
        }
        return shelf;
      },

      setShelfLevel: (shelfId, level) => {
        const shelf = get().shelves.find((s) => s.id === shelfId);
        if (!shelf) return;
        const updated = { ...shelf, level };
        set((state) => ({ shelves: state.shelves.map((s) => (s.id === shelfId ? updated : s)) }));
        persist('saveShelf', updated.id, storage.saveShelf(updated));
        sync.publish({ type: 'shelf', shelf: updated });
      },

      deleteShelf: (shelfId) => {
        for (const story of Object.values(get().stories)) {
          if (story.shelfId === shelfId) get().deleteStory(story.id);
        }
        set((state) => ({ shelves: state.shelves.filter((s) => s.id !== shelfId) }));
        persist('removeShelf', shelfId, storage.removeShelf(shelfId));
        sync.publish({ type: 'shelf-deleted', id: shelfId });
      },

      requestStory: (shelfId, { level, length, topic }) => {
        if (!get().shelves.some((s) => s.id === shelfId)) return null;
        const story: Story = {
          id: newId(),
          shelfId,
          level,
          length,
          topic,
          topicLabel: topicLabel(topic),
          title: '',
          summary: '',
          sentences: [],
          status: 'queued',
          usage: { input: 0, output: 0 },
          model: get().settings.model,
          createdAt: Date.now(),
        };
        enqueue(story);
        return story.id;
      },

      resumeStory: (storyId) => {
        const story = get().stories[storyId];
        if (!story || story.status !== 'failed') return;
        // Use the model that is selected now: the usual reason to resume is a fixed key or model.
        enqueue({ ...story, status: 'queued', error: undefined, model: get().settings.model });
      },

      deleteStory: (storyId) => {
        forgetStory(storyId);
        persist('removeStory', storyId, storage.removeStory(storyId));
        sync.publish({ type: 'story-deleted', id: storyId });
      },

      markRead: (storyId) => {
        const story = get().stories[storyId];
        if (!story) return;
        const now = Date.now();
        // Rereading counts toward the streak too, so the day is recorded even for a story read before.
        const days = get().settings.readingDays ?? [];
        if (!days.includes(dayKey(now))) get().updateSettings({ readingDays: addReadingDay(days, now) });
        if (!story.readAt) putStory({ ...story, readAt: now });
      },

      setReading: (storyId, reading) => {
        const story = get().stories[storyId];
        if (!story || story.status !== 'ready') return;
        const now = Date.now();
        // Completed implies read. Stepping back forgets the later mark but keeps when it was first read.
        const readAt = reading === 'new' ? undefined : (story.readAt ?? now);
        const completedAt = reading === 'completed' ? (story.completedAt ?? now) : undefined;
        if (readAt === story.readAt && completedAt === story.completedAt) return;
        putStory({ ...story, readAt, completedAt });
      },

      makeQuiz: (storyId) => {
        const { settings, stories, shelves } = get();
        const story = stories[storyId];
        const shelf = shelves.find((s) => s.id === story?.shelfId);
        if (!story || !shelf || story.status !== 'ready' || quizzes.has(storyId)) return;
        const { model } = settings;
        // Questions it already had stay until new ones arrive, and stay if writing new ones fails.
        const previous = story.quiz?.questions ?? [];
        const finish = (quiz: Story['quiz'], usage?: Story['usage']) => {
          const latest = get().stories[storyId];
          if (!latest) return;
          const total = usage ? { input: latest.usage.input + usage.input, output: latest.usage.output + usage.output } : latest.usage;
          putStory({ ...latest, quiz, usage: total });
        };
        const missing = missingKey(model, 'try again');
        if (missing) {
          finish({ state: 'failed', questions: previous, error: missing.message });
          return;
        }
        putStory({ ...story, quiz: { state: 'making', questions: previous } });
        quizzes.add(storyId, async (signal) => {
          try {
            const { questions, usage } = await sync.making(storyId, async () => {
              const { writeQuiz } = await import('./ai/quiz');
              return writeQuiz(story, shelf, await callerFor(model, 'try again'), signal);
            });
            if (!signal.aborted) finish({ state: 'ready', questions }, usage);
          } catch (error) {
            const failure = asStoryError(error);
            if (failure.kind === 'aborted' || signal.aborted) return;
            logFailure('quiz.failed', failure, { storyId, model });
            finish({ state: 'failed', questions: previous, error: failure.message });
          }
        });
      },

      saveApiKey: async (provider, key) => {
        const trimmed = key.trim();
        if (!trimmed) throw new StoryError('setup', 'Paste your API key first.');
        // Checked against a model of this provider: the selected one, or the provider's default.
        const { model } = get().settings;
        await providers[provider].verify(trimmed, providerOf(model) === provider ? model : PROVIDERS[provider].defaultModel);
        get().updateSettings({ [KEY_FIELD[provider]]: trimmed });
      },

      refreshModels: async (provider) => {
        const { name } = PROVIDERS[provider];
        const key = keyOf(get().settings, provider);
        if (!key) throw new StoryError('setup', `Add a ${name} key first.`);
        const before = new Set(modelChoices(provider, get().settings.remoteModels[provider]).map((m) => m.id));
        const remote = await providers[provider].listModels(key);
        if (remote.length === 0) throw new StoryError('api', `${name} reported no models for this key.`);
        // Read the settings again: they may have changed while the request was out.
        get().updateSettings({ remoteModels: { ...get().settings.remoteModels, [provider]: remote } });
        const after = modelChoices(provider, remote);
        return { added: after.filter((m) => !before.has(m.id)).length, gone: after.filter((m) => m.status === 'gone').length };
      },

      drawMissingCovers: () => {
        if (!picturesOn()) return;
        for (const story of storiesWithoutCover(get().stories)) requestCover(story.id);
      },

      loadCover: (storyId) => storage.loadCover(storyId),

      eraseEverything: async () => {
        for (const queue of allJobs) queue.cancelAll();
        // Empty the library in memory first: a reply still in flight then finds no story to save,
        // so nothing can be written back while storage is being cleared.
        set({ shelves: [], stories: {} });
        await storage.clearLibrary();
        storage.clearSettings();
        clearLog();
        set({ settings: storage.loadSettings() });
        sync.publish({ type: 'erased' });
      },
    };
  });
}
