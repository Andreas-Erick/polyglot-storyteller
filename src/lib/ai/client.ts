import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { asStoryError, parseReply, StoryError, type AiCaller, type AiRequest, type AiResult } from './caller';

export { StoryError } from './caller';
export type { AiCaller, AiRequest, AiResult, Effort, StoryErrorKind } from './caller';

// Each reply may use as many tokens as the model allows. Thinking counts
// towards the limit, and both the thinking and the text grow with the length
// of the story, so any fixed cap below the model's own cuts long stories off.
// Tokens are billed as used, so the ceiling costs nothing by itself. Replies
// are streamed, which keeps long generations clear of HTTP timeouts.
//
// Used only when the model's ceiling cannot be looked up: every model the
// app can be pointed at accepts it.
const FALLBACK_MAX_TOKENS = 32000;

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function makeClient(apiKey: string): Anthropic {
  return new Anthropic({
    apiKey,
    // The key belongs to the person using the app and never leaves their
    // device except to call the Claude API directly.
    dangerouslyAllowBrowser: true,
    maxRetries: 3,
  });
}

export function toStoryError(error: unknown): StoryError {
  if (error instanceof StoryError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new StoryError('aborted', 'Cancelled.', { cause: error });
  if (error instanceof Anthropic.AuthenticationError) {
    return new StoryError('auth', 'The Claude API key was rejected. Check the key in Settings.', { cause: error });
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new StoryError('auth', 'This API key is not allowed to use the selected model. Pick another model in Settings.', { cause: error });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new StoryError('rate', 'The Claude API rate limit was reached. Wait a minute, then resume.', { cause: error });
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new StoryError('network', 'Could not reach the Claude API. Check your internet connection, then resume.', { cause: error });
  }
  if (error instanceof Anthropic.APIError) {
    const status = error.status ? ` (${error.status})` : '';
    return new StoryError('api', `The Claude API returned an error${status}: ${error.message}`, { cause: error });
  }
  return asStoryError(error);
}

export interface RawReply {
  stop_reason: string | null;
  content: Array<{ type: string; text?: string }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
}

export function readReply<T>(reply: RawReply, schema: z.ZodType<T>): AiResult<T> {
  // Always look at stop_reason before trusting the content.
  if (reply.stop_reason === 'refusal') {
    throw new StoryError('refusal', 'The model declined to write this. Try a different topic.');
  }
  if (reply.stop_reason === 'max_tokens') {
    throw new StoryError('truncated', 'The reply was cut off before it finished. Resume to try again.');
  }
  const text = reply.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('');
  const data = parseReply(text, schema);
  const u = reply.usage;
  return {
    data,
    usage: {
      input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
      output: u.output_tokens,
    },
  };
}

/** The part of the SDK client the caller uses. Tests pass a stand-in at this HTTP boundary. */
export type MessagesClient = Pick<Anthropic, 'messages' | 'beta' | 'models'>;

/** The most output tokens the model accepts per reply, as the Models API reports it (free to ask). */
async function outputCeiling(client: MessagesClient, model: string): Promise<number> {
  try {
    const info = await client.models.retrieve(model);
    return info.max_tokens && info.max_tokens > 0 ? info.max_tokens : FALLBACK_MAX_TOKENS;
  } catch {
    // Not knowing the ceiling must not stop the story: the reply itself reports any real problem with the key.
    return FALLBACK_MAX_TOKENS;
  }
}

export function createAiCaller(apiKey: string, model: string, client: MessagesClient = makeClient(apiKey)): AiCaller {
  // Set to false if the API turns down the fallback option, so later calls skip it.
  let useFallback = true;
  // Looked up on the first call and kept for the rest.
  let ceiling: Promise<number> | undefined;

  return async function call<T>(request: AiRequest<T>): Promise<AiResult<T>> {
    const messages = [{ role: 'user' as const, content: request.user }];
    try {
      ceiling ??= outputCeiling(client, model);
      const maxTokens = await ceiling;
      if (useFallback) {
        try {
          // If the chosen model declines a request for policy reasons, the
          // API retries it on that model's default fallback within the same
          // call. Models without a fallback simply ignore the option.
          const stream = client.beta.messages.stream(
            {
              model,
              max_tokens: maxTokens,
              system: request.system,
              messages,
              thinking: { type: 'adaptive' },
              output_config: { effort: request.effort, format: betaZodOutputFormat(request.schema) },
              betas: [FALLBACK_BETA],
              fallbacks: 'default',
            },
            { signal: request.signal },
          );
          return readReply(await stream.finalMessage(), request.schema);
        } catch (error) {
          if (!(error instanceof Anthropic.BadRequestError)) throw error;
          // The request shape was rejected. Try once more without the
          // fallback option; a real problem (such as an empty credit
          // balance) fails again below and is reported from there.
          useFallback = false;
        }
      }
      const stream = client.messages.stream(
        {
          model,
          max_tokens: maxTokens,
          system: request.system,
          messages,
          thinking: { type: 'adaptive' },
          output_config: { effort: request.effort, format: zodOutputFormat(request.schema) },
        },
        { signal: request.signal },
      );
      return readReply(await stream.finalMessage(), request.schema);
    } catch (error) {
      throw toStoryError(error);
    }
  };
}

/** The models this key can use, newest first, as the API reports them now. */
export async function listClaudeModels(apiKey: string, client: Pick<Anthropic, 'models'> = makeClient(apiKey)): Promise<{ id: string; label: string }[]> {
  const found: { id: string; label: string }[] = [];
  try {
    for await (const model of client.models.list({ limit: 100 })) {
      if (model.id.startsWith('claude-')) found.push({ id: model.id, label: model.display_name || model.id });
    }
  } catch (error) {
    throw toStoryError(error);
  }
  return found;
}

/** Checks that the key works and can see the model. Costs nothing. */
export async function verifyApiKey(apiKey: string, model: string): Promise<void> {
  try {
    await makeClient(apiKey).models.retrieve(model);
  } catch (error) {
    throw toStoryError(error);
  }
}
