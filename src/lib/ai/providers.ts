import type { Provider } from '../catalog';
import type { AiCaller } from './caller';

/**
 * Everything the app does with a provider, in one place. Each entry loads its provider's code only when it is
 * first used, so neither SDK nor client is part of the first page load. A new provider is a new caller module
 * (see client.ts and gemini.ts), an entry here, and its models and key details in catalog.ts.
 */
export interface ProviderApi {
  connect(apiKey: string, model: string): Promise<AiCaller>;
  /** Checks that the key works and can see the model. Costs nothing. */
  verify(apiKey: string, model: string): Promise<void>;
}

export const PROVIDER_API: Record<Provider, ProviderApi> = {
  claude: {
    connect: async (apiKey, model) => (await import('./client')).createAiCaller(apiKey, model),
    verify: async (apiKey, model) => (await import('./client')).verifyApiKey(apiKey, model),
  },
  gemini: {
    connect: async (apiKey, model) => (await import('./gemini')).createGeminiCaller(apiKey, model),
    verify: async (apiKey, model) => (await import('./gemini')).verifyGeminiKey(apiKey, model),
  },
};
