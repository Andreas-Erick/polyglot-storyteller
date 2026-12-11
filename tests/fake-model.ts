import type { AiCaller, AiRequest } from '../src/lib/ai/caller';
import type { ProviderApi } from '../src/lib/ai/providers';
import type { Provider } from '../src/lib/catalog';
import { AuthorSchema, GlossCheckSchema, GlossSchema, ProofSchema, QuizSchema } from '../src/lib/ai/schemas';

/** A stand-in for Claude: answers each of the four pipeline prompts with predictable, schema-valid replies. */

export type Handlers = {
  author?: () => unknown;
  proof?: (round: number, user: string) => unknown;
  gloss?: (call: number, user: string) => unknown;
  check?: (user: string) => unknown;
  quiz?: (user: string) => unknown;
};

export const cleanProof = { issues: [], unsure: [], level_fit: 'fits', confidence: 'high' };
export const cleanCheck = { word_corrections: [], translation_corrections: [], unsure: [], text_concerns: [] };

/** Annotates every numbered word found in the prompt with a predictable gloss. */
export function glossEverything(user: string) {
  const sentences = [...user.matchAll(/<sentence n="(\d+)">\n<text>.*?<\/text>\n<words>(.*?)<\/words>/g)].map((m) => ({
    n: Number(m[1]),
    translation: `Übersetzung ${m[1]}`,
    words: m[2].split(' | ').map((pair) => {
      const [i, word] = pair.split('=');
      return { i: Number(i), gloss: `de:${word}`, lemma: word.toLowerCase(), note: '', phrase: '' };
    }),
  }));
  return { sentences };
}

export function fakeAi(handlers: Handlers) {
  const calls = { author: 0, proof: 0, gloss: 0, check: 0 };
  // Counted apart: questions are not part of making a story.
  const quizCalls = { count: 0 };
  const ai: AiCaller = async <T>(request: AiRequest<T>) => {
    let data: unknown;
    if (request.schema === (AuthorSchema as unknown)) {
      calls.author++;
      data = (handlers.author ?? defaultAuthor)();
    } else if (request.schema === (ProofSchema as unknown)) {
      calls.proof++;
      data = handlers.proof ? handlers.proof(calls.proof, request.user) : cleanProof;
    } else if (request.schema === (GlossSchema as unknown)) {
      calls.gloss++;
      data = handlers.gloss ? handlers.gloss(calls.gloss, request.user) : glossEverything(request.user);
    } else if (request.schema === (GlossCheckSchema as unknown)) {
      calls.check++;
      data = handlers.check ? handlers.check(request.user) : cleanCheck;
    } else if (request.schema === (QuizSchema as unknown)) {
      quizCalls.count++;
      data = handlers.quiz ? handlers.quiz(request.user) : defaultQuiz();
    } else {
      throw new Error('unexpected schema');
    }
    return { data: request.schema.parse(data), usage: { input: 10, output: 5 } };
  };
  return { ai, calls, quizCalls };
}

export function defaultAuthor() {
  return {
    title: 'Kaffi',
    summary: 'Anna trinkt Kaffee.',
    paragraphs: [['Anna drekkur kaffi.', 'Hún  er glöð. '], [''], ['„Takk!“ segir hún.']],
    emoji: '☕',
  };
}

export function defaultQuiz() {
  return {
    questions: [
      { question: 'Hvað drekkur Anna?', question_translation: 'Was trinkt Anna?', answer: ' Hún drekkur  kaffi. ', answer_translation: 'Kaffee.' },
      { question: 'Er hún glöð?', question_translation: 'Ist sie froh?', answer: 'Já.', answer_translation: 'Ja.' },
    ],
  };
}

/**
 * A provider registry for the library in which every provider connects to the given caller. `overrides` replaces
 * what one provider does, to script key checks and model lists.
 */
export function fakeProviders(
  connect: (provider: Provider, apiKey: string, model: string) => Promise<AiCaller>,
  overrides: Partial<Record<Provider, Partial<ProviderApi>>> = {},
): Record<Provider, ProviderApi> {
  const entry = (provider: Provider): ProviderApi => ({
    connect: (apiKey, model) => connect(provider, apiKey, model),
    verify: async () => {},
    listModels: async () => [],
    ...overrides[provider],
  });
  return { claude: entry('claude'), gemini: entry('gemini') };
}
