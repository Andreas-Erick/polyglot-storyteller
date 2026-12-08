import { z } from 'zod';
import type { CoverImage } from '../types';
import { asStoryError, parseReply, StoryError, type AiCaller, type AiRequest, type AiResult, type Effort } from './caller';

/**
 * Gemini, called over its REST API with plain fetch (no SDK, so nothing extra is downloaded for Claude users).
 * Replies are structured: the request carries the reply schema as JSON Schema and the reply is checked against it.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_OUTPUT_TOKENS = 32000;
/** Waits before retrying a rate-limited or failed request (the Claude SDK does the same for Claude). */
const RETRY_DELAYS_MS = [1500, 4000, 9000];

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface GeminiOptions {
  fetch?: FetchLike;
  /** Waits between retries. Tests pass one that returns at once. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const THINKING_LEVEL: Record<Effort, 'low' | 'medium' | 'high'> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'high',
  max: 'high',
};

/** The JSON Schema keywords Gemini's structured output understands; anything else is left out. */
const SCHEMA_KEYWORDS = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'items', 'prefixItems', 'minItems', 'maxItems',
  'enum', 'format', 'minimum', 'maximum', 'anyOf', 'title', 'description',
]);

function keepSupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(keepSupported);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!SCHEMA_KEYWORDS.has(key)) continue;
    // "properties" maps field names to schemas: keep every name, clean each schema.
    out[key] =
      key === 'properties'
        ? Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, schema]) => [name, keepSupported(schema)]))
        : keepSupported(value);
  }
  return out;
}

/** The reply schema as the JSON Schema Gemini accepts. */
export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  return keepSupported(z.toJSONSchema(schema)) as Record<string, unknown>;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });

interface GeminiErrorBody {
  error?: { code?: number; message?: string; status?: string; details?: { reason?: string }[] };
}

async function readError(response: Response): Promise<{ message: string; reason: string }> {
  try {
    const body = (await response.json()) as GeminiErrorBody;
    const reason = body.error?.details?.find((d) => d.reason)?.reason ?? body.error?.status ?? '';
    return { message: body.error?.message ?? response.statusText, reason };
  } catch {
    return { message: response.statusText, reason: '' };
  }
}

function httpError(status: number, { message, reason }: { message: string; reason: string }): StoryError {
  if (reason === 'API_KEY_INVALID' || /api key/i.test(message)) {
    return new StoryError('auth', 'The Gemini API key was rejected. Check the key in Settings.');
  }
  if (status === 401 || status === 403) {
    return new StoryError('auth', 'This Gemini API key is not allowed to use the selected model. Pick another model in Settings.');
  }
  if (status === 404) {
    return new StoryError('auth', 'The selected Gemini model is not available to this key. Pick another model in Settings.');
  }
  if (status === 429) {
    return new StoryError('rate', 'The Gemini API rate limit or quota was reached. Wait a minute, then resume.');
  }
  return new StoryError('api', `The Gemini API returned an error (${status}): ${message}`);
}

function toGeminiError(error: unknown): StoryError {
  if (error instanceof StoryError) return error;
  if (error instanceof Error && error.name === 'AbortError') return new StoryError('aborted', 'Cancelled.');
  // fetch rejects with a TypeError when the request never reached the server.
  if (error instanceof TypeError) {
    return new StoryError('network', 'Could not reach the Gemini API. Check your internet connection, then resume.');
  }
  return asStoryError(error);
}

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY', 'LANGUAGE']);

export interface GeminiReply {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

export function readGeminiReply<T>(reply: GeminiReply, schema: z.ZodType<T>): AiResult<T> {
  if (reply.promptFeedback?.blockReason) {
    throw new StoryError('refusal', 'Gemini declined to write this. Try a different topic.');
  }
  const candidate = reply.candidates?.[0];
  if (!candidate) throw new StoryError('invalid', 'Gemini sent an empty reply. Resume to try again.');
  // Always look at why the reply ended before trusting its content.
  if (candidate.finishReason && BLOCKED.has(candidate.finishReason)) {
    throw new StoryError('refusal', 'Gemini declined to write this. Try a different topic.');
  }
  if (candidate.finishReason === 'MAX_TOKENS') {
    throw new StoryError('truncated', 'The reply was cut off before it finished. Resume to try again.');
  }
  const text = (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');
  const u = reply.usageMetadata ?? {};
  return {
    data: parseReply(text, schema),
    // Thinking is billed as output.
    usage: { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) },
  };
}

const retryable = (status: number) => status === 429 || status >= 500;

export function createGeminiCaller(apiKey: string, model: string, options: GeminiOptions = {}): AiCaller {
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? defaultSleep;
  // Set to false if the model turns down the thinking setting, so later calls leave it out.
  let useThinking = true;

  const post = (request: AiRequest<unknown>, thinking: boolean) =>
    send(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      // The key goes in a header, never in the URL, so it stays out of logs and history.
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.user }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: geminiSchema(request.schema),
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          ...(thinking ? { thinkingConfig: { thinkingLevel: THINKING_LEVEL[request.effort] } } : {}),
        },
      }),
      signal: request.signal,
    });

  return async function call<T>(request: AiRequest<T>): Promise<AiResult<T>> {
    try {
      for (let attempt = 0; ; attempt++) {
        let response = await post(request as AiRequest<unknown>, useThinking);
        if (response.status === 400 && useThinking) {
          const failure = await readError(response);
          if (!/thinking/i.test(failure.message)) throw httpError(400, failure);
          useThinking = false;
          response = await post(request as AiRequest<unknown>, false);
        }
        if (response.ok) return readGeminiReply((await response.json()) as GeminiReply, request.schema);
        if (retryable(response.status) && attempt < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempt], request.signal);
          continue;
        }
        throw httpError(response.status, await readError(response));
      }
    } catch (error) {
      throw toGeminiError(error);
    }
  };
}

/* ------------------------------ cover pictures ------------------------------ */

/** Draws the cover pictures: Gemini's fastest and cheapest image model. */
export const COVER_MODEL = 'gemini-3.1-flash-lite-image';

export interface GeminiImageReply {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } }[] } }[];
}

const DECLINED = 'Gemini would not draw a cover for this story.';

/** The finished picture in a reply. Pictures the model drew while thinking are drafts and are skipped. */
export function readGeminiImage(reply: GeminiImageReply): CoverImage {
  if (reply.promptFeedback?.blockReason) throw new StoryError('refusal', DECLINED);
  const candidate = reply.candidates?.[0];
  if (candidate?.finishReason && BLOCKED.has(candidate.finishReason)) throw new StoryError('refusal', DECLINED);
  const pictures = (candidate?.content?.parts ?? []).filter((part) => !part.thought && part.inlineData?.data);
  const last = pictures.at(-1)?.inlineData;
  if (!last?.data) throw new StoryError('invalid', 'Gemini sent no picture. Try again later.');
  const binary = atob(last.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { mimeType: last.mimeType || 'image/png', bytes };
}

/** Draws one book cover (portrait, 2:3) from a description. */
export async function drawGeminiCover(apiKey: string, prompt: string, options: GeminiOptions & { signal?: AbortSignal } = {}): Promise<CoverImage> {
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? defaultSleep;
  try {
    for (let attempt = 0; ; attempt++) {
      const response = await send(`${API}/models/${COVER_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } },
        }),
        signal: options.signal,
      });
      if (response.ok) return readGeminiImage((await response.json()) as GeminiImageReply);
      if (retryable(response.status) && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt], options.signal);
        continue;
      }
      const failure = await readError(response);
      // The text-model messages would point at the model setting, which does not choose the picture model.
      if ((response.status === 403 || response.status === 404) && failure.reason !== 'API_KEY_INVALID') {
        throw new StoryError('auth', `This Gemini key cannot use the picture model (${COVER_MODEL}).`);
      }
      throw httpError(response.status, failure);
    }
  } catch (error) {
    throw toGeminiError(error);
  }
}

/** Gemini models that are not text generators the app could use (images, speech, embeddings, live audio…). */
const NOT_FOR_STORIES = /(embedding|tts|image|audio|live|aqa|robotics|computer-use|veo|imagen|lyria|banana)/i;

interface GeminiModelList {
  models?: { name?: string; displayName?: string; supportedGenerationMethods?: string[] }[];
  nextPageToken?: string;
}

/** The text models this key can use, as the API reports them now. */
export async function listGeminiModels(apiKey: string, options: GeminiOptions = {}): Promise<{ id: string; label: string }[]> {
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  const found: { id: string; label: string }[] = [];
  try {
    let pageToken = '';
    // Pages until the API stops returning a token; capped so a misbehaving reply cannot loop forever.
    for (let page = 0; page < 20; page++) {
      const query = `pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const response = await send(`${API}/models?${query}`, { headers: { 'x-goog-api-key': apiKey } });
      if (!response.ok) throw httpError(response.status, await readError(response));
      const body = (await response.json()) as GeminiModelList;
      for (const model of body.models ?? []) {
        const id = (model.name ?? '').replace(/^models\//, '');
        if (!id.startsWith('gemini-') || NOT_FOR_STORIES.test(id)) continue;
        if (!model.supportedGenerationMethods?.includes('generateContent')) continue;
        if (!found.some((f) => f.id === id)) found.push({ id, label: model.displayName || id });
      }
      if (!body.nextPageToken) break;
      pageToken = body.nextPageToken;
    }
  } catch (error) {
    throw toGeminiError(error);
  }
  return found;
}

/** Checks that the key works and can see the model. Costs nothing. */
export async function verifyGeminiKey(apiKey: string, model: string, options: GeminiOptions = {}): Promise<void> {
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  try {
    const response = await send(`${API}/models/${encodeURIComponent(model)}`, { headers: { 'x-goog-api-key': apiKey } });
    if (!response.ok) throw httpError(response.status, await readError(response));
  } catch (error) {
    throw toGeminiError(error);
  }
}
