import type { z } from 'zod';
import type { Usage } from '../types';

/**
 * What the pipeline needs from a model, whichever provider runs it: one structured call that returns data matching
 * a schema. Claude (client.ts) and Gemini (gemini.ts) each implement it; tests pass a fake.
 */

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AiRequest<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  effort: Effort;
  signal?: AbortSignal;
}

export interface AiResult<T> {
  data: T;
  usage: Usage;
}

/** One structured call to the model. Injected into the pipeline so tests can replace it. */
export type AiCaller = <T>(request: AiRequest<T>) => Promise<AiResult<T>>;

export type StoryErrorKind = 'auth' | 'rate' | 'network' | 'refusal' | 'truncated' | 'invalid' | 'api' | 'aborted' | 'setup';

/** An error whose message is written for the person using the app. */
export class StoryError extends Error {
  kind: StoryErrorKind;
  constructor(kind: StoryErrorKind, message: string) {
    super(message);
    this.name = 'StoryError';
    this.kind = kind;
  }
}

/** Any failure as a StoryError. Callers already translate their own provider's errors; this covers the rest. */
export function asStoryError(error: unknown): StoryError {
  if (error instanceof StoryError) return error;
  if (error instanceof Error && error.name === 'AbortError') return new StoryError('aborted', 'Cancelled.');
  return new StoryError('api', error instanceof Error ? error.message : String(error));
}

/** Parses the JSON text of a reply and checks it against the schema. */
export function parseReply<T>(text: string, schema: z.ZodType<T>): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new StoryError('invalid', 'The model sent a reply the app could not read. Resume to try again.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new StoryError('invalid', 'The model sent a reply in an unexpected shape. Resume to try again.');
  }
  return parsed.data;
}
