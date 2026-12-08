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

/**
 * An error whose message is written for the person using the app. `cause` keeps what actually went wrong (the
 * provider's error with its status, a parse error, a bug's stack) for the diagnostic log; the reader never sees it.
 */
export class StoryError extends Error {
  kind: StoryErrorKind;
  constructor(kind: StoryErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'StoryError';
    this.kind = kind;
  }
}

/** Any failure as a StoryError. Callers already translate their own provider's errors; this covers the rest. */
export function asStoryError(error: unknown): StoryError {
  if (error instanceof StoryError) return error;
  if (error instanceof Error && error.name === 'AbortError') return new StoryError('aborted', 'Cancelled.', { cause: error });
  return new StoryError('api', error instanceof Error ? error.message : String(error), { cause: error });
}

/** Parses the JSON text of a reply and checks it against the schema. */
export function parseReply<T>(text: string, schema: z.ZodType<T>): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new StoryError('invalid', 'The model sent a reply the app could not read. Resume to try again.', {
      cause: new Error(`${error instanceof Error ? error.message : String(error)} (reply was ${text.length} characters)`),
    });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // The cause says which fields were wrong, without the story text itself.
    const fields = parsed.error.issues.slice(0, 10).map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new StoryError('invalid', 'The model sent a reply in an unexpected shape. Resume to try again.', {
      cause: new Error(fields.join('; ')),
    });
  }
  return parsed.data;
}
