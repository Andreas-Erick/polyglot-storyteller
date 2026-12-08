import * as db from './db';
import { createLibrary } from './library';
import { browserTabSync } from './tabs';

/** The app's library, kept in IndexedDB and localStorage, with stories written by Claude or Gemini. */
export const useStore = createLibrary({
  storage: db,
  sync: browserTabSync(),
  connect: async (provider, apiKey, model) =>
    provider === 'gemini'
      ? (await import('./ai/gemini')).createGeminiCaller(apiKey, model)
      : (await import('./ai/client')).createAiCaller(apiKey, model),
});
