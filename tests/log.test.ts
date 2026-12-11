import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { asStoryError, parseReply, StoryError, type AiCaller } from '../src/lib/ai/caller';
import { createLibrary } from '../src/lib/library';
import { clearLog, installCrashLogging, log, logEntries, logText, MAX_ENTRIES } from '../src/lib/log';
import { fakeAi, fakeProviders } from './fake-model';
import { memoryStorage } from './memory-storage';

const CLAUDE_KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
const GOOGLE_KEY = 'AIzaSyA1234567890abcdefghijklmnopqrstu';

const last = () => logEntries().at(-1)!;
const text = () => JSON.stringify(logEntries());

async function until(condition: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('condition was never met');
}

beforeEach(() => clearLog());

describe('diagnostic log', () => {
  it('never keeps an API key, by field name or inside any text', () => {
    log.info('settings', { apiKey: CLAUDE_KEY, geminiKey: GOOGLE_KEY, inputTokens: 1200 });
    log.error('call.failed', new Error(`401 for key ${CLAUDE_KEY}`, { cause: new Error(`bad ${GOOGLE_KEY}`) }), {
      note: `Bearer ${CLAUDE_KEY}`,
    });

    expect(text()).not.toContain(CLAUDE_KEY);
    expect(text()).not.toContain(GOOGLE_KEY);
    expect(text()).not.toContain('abcdefghijklmnopqrstuvwxyz');
    // A token count is not a token.
    expect(logEntries()[0].fields?.inputTokens).toBe(1200);
  });

  it('keeps an error with its stack, the provider status and the whole cause chain', () => {
    const http = Object.assign(new Error('Resource exhausted'), { name: 'GeminiHttpError', status: 429, code: 'RATE_LIMIT_EXCEEDED' });
    log.error('story.failed', new StoryError('rate', 'Wait a minute.', { cause: http }), { storyId: 's1' });

    const err = last().fields?.err as Record<string, any>;
    expect(err).toMatchObject({ type: 'StoryError', kind: 'rate', message: 'Wait a minute.' });
    expect(err.stack).toContain('StoryError');
    expect(err.cause).toMatchObject({ type: 'GeminiHttpError', status: 429, code: 'RATE_LIMIT_EXCEEDED', message: 'Resource exhausted' });
    expect(last().fields?.storyId).toBe('s1');
  });

  it('never throws, whatever it is given', () => {
    const circular: Record<string, unknown> = { name: 'loop' };
    circular.self = circular;
    expect(() => log.info('odd', { circular, big: 10n, fn: () => 1, sym: Symbol('x') })).not.toThrow();
    expect(() => log.error('odd', 'a plain string thrown')).not.toThrow();
    expect(last().fields?.err).toBe('a plain string thrown');
    expect(logEntries()).toHaveLength(2);
  });

  it('keeps only the most recent entries', () => {
    for (let i = 0; i < MAX_ENTRIES + 25; i++) log.info('tick', { i });
    expect(logEntries()).toHaveLength(MAX_ENTRIES);
    expect(logEntries()[0].fields?.i).toBe(25);
  });

  it('copies as one JSON object per line, header first', () => {
    log.warn('one');
    const lines = logText({ version: '1.2.3' }).split('\n').map((line) => JSON.parse(line));
    expect(lines[0]).toEqual({ version: '1.2.3' });
    expect(lines[1]).toMatchObject({ level: 'warn', event: 'one' });
  });

  it('logs errors and rejections that nothing else caught', () => {
    const target = new EventTarget();
    installCrashLogging(target as unknown as Window);
    const rejection = Object.assign(new Event('unhandledrejection'), { reason: new TypeError('x is undefined') });
    target.dispatchEvent(rejection);
    expect(last()).toMatchObject({ level: 'error', event: 'app.unhandled_rejection' });
    expect((last().fields?.err as Record<string, unknown>).type).toBe('TypeError');
  });
});

describe('errors keep what really went wrong', () => {
  it('a bug inside the pipeline keeps its stack behind the message the reader sees', () => {
    const bug = new TypeError("Cannot read properties of undefined (reading 'text')");
    const shown = asStoryError(bug);
    expect(shown.kind).toBe('api');
    expect(shown.cause).toBe(bug);
  });

  it('a reply in the wrong shape says which fields were wrong', () => {
    const schema = z.object({ title: z.string(), paragraphs: z.array(z.array(z.string())) });
    let thrown: unknown;
    try {
      parseReply(JSON.stringify({ title: 3, paragraphs: [] }), schema);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(StoryError);
    expect(String((thrown as StoryError & { cause: Error }).cause.message)).toMatch(/^title:/);
  });
});

describe('the library logs its boundaries', () => {
  it('logs one line for each finished story', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => fakeAi({}).ai) });
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => logEntries().filter((e) => e.event === 'story.finished').length === 3);

    const finished = logEntries().find((e) => e.event === 'story.finished')!;
    expect(finished.level).toBe('info');
    expect(finished.fields).toMatchObject({ level: 'A1', model: 'model-a' });
    expect(typeof finished.fields?.durationMs).toBe('number');
  });

  it('logs a failed story with its stage and the original error, at error level for a bug', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const broken: AiCaller = async () => {
      throw new TypeError('boom inside the pipeline');
    };
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => broken) });
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => Object.values(lib.getState().stories).every((s) => s.status === 'failed'));

    const failed = logEntries().find((e) => e.event === 'story.failed')!;
    expect(failed.level).toBe('error');
    expect(failed.fields?.stage).toBe('writing');
    const err = failed.fields?.err as Record<string, any>;
    expect(err.cause).toMatchObject({ type: 'TypeError', message: 'boom inside the pipeline' });
    expect(err.cause.stack).toContain('boom inside the pipeline');
  });

  it('logs a rate limit as a warning, not an error', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const limited: AiCaller = async () => {
      throw new StoryError('rate', 'Wait a minute, then resume.');
    };
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => limited) });
    await lib.getState().init();
    lib.getState().createShelf('is', 'en', 'A1');
    await until(() => logEntries().some((e) => e.event === 'story.failed'));
    expect(logEntries().find((e) => e.event === 'story.failed')!.level).toBe('warn');
  });

  it('logs a storage write that failed instead of losing it silently', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    mem.storage.saveShelf = async () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => fakeAi({}).ai) });
    await lib.getState().init();
    const shelf = lib.getState().createShelf('is', 'en', 'A1');
    await until(() => logEntries().some((e) => e.event === 'storage.write_failed'));

    const failed = logEntries().find((e) => e.event === 'storage.write_failed')!;
    expect(failed.fields).toMatchObject({ op: 'saveShelf', id: shelf.id });
    expect((failed.fields?.err as Record<string, unknown>).type).toBe('QuotaExceededError');
  });

  it('logs why the library could not be loaded', async () => {
    const mem = memoryStorage();
    mem.storage.loadLibrary = async () => {
      throw new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError');
    };
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => fakeAi({}).ai) });
    await lib.getState().init();
    expect(lib.getState().ready).toBe(true);
    expect(last()).toMatchObject({ level: 'error', event: 'storage.load_failed' });
  });

  it('erasing everything also erases the log', async () => {
    const mem = memoryStorage({ settings: { apiKey: 'key' } });
    const lib = createLibrary({ storage: mem.storage, providers: fakeProviders(async () => fakeAi({}).ai) });
    await lib.getState().init();
    log.warn('something');
    await lib.getState().eraseEverything();
    expect(logEntries()).toHaveLength(0);
  });
});
