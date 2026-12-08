import * as db from './db';
import { PROVIDER_API } from './ai/providers';
import { createLibrary } from './library';
import { browserTabSync } from './tabs';

/** The app's library, kept in IndexedDB and localStorage, with stories written by Claude or Gemini. */
export const useStore = createLibrary({
  storage: db,
  sync: browserTabSync(),
  connect: (provider, apiKey, model) => PROVIDER_API[provider].connect(apiKey, model),
  drawCover: async (geminiKey, prompt, signal) => (await import('./ai/gemini')).drawGeminiCover(geminiKey, prompt, { signal }),
});
