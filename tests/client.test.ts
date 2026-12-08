import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createAiCaller, listClaudeModels, readReply, toStoryError, type MessagesClient, type RawReply } from '../src/lib/ai/client';

const Schema = z.object({ word: z.string() });

function reply(over: Partial<RawReply> = {}): RawReply {
  return {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: '{"word":"hestur"}' }],
    usage: { input_tokens: 100, output_tokens: 20 },
    ...over,
  };
}

const status = (code: number) => Anthropic.APIError.generate(code, undefined, 'boom', new Headers());

describe('readReply', () => {
  it('parses the JSON text against the schema', () => {
    expect(readReply(reply(), Schema).data).toEqual({ word: 'hestur' });
  });

  it('counts cached input tokens as input, so the cost shown is not too low', () => {
    const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900, cache_creation_input_tokens: 50 };
    expect(readReply(reply({ usage }), Schema).usage).toEqual({ input: 1050, output: 20 });
  });

  it('joins text blocks and ignores thinking blocks', () => {
    const content = [{ type: 'thinking' }, { type: 'text', text: '{"word":' }, { type: 'text', text: '"kaffi"}' }];
    expect(readReply(reply({ content }), Schema).data).toEqual({ word: 'kaffi' });
  });

  it.each([
    ['a refusal', reply({ stop_reason: 'refusal' }), 'refusal'],
    ['a cut-off reply, even when its text happens to parse', reply({ stop_reason: 'max_tokens' }), 'truncated'],
    ['text that is not JSON', reply({ content: [{ type: 'text', text: 'Sure! Here' }] }), 'invalid'],
    ['JSON of the wrong shape', reply({ content: [{ type: 'text', text: '{"other":1}' }] }), 'invalid'],
  ])('turns %s into a story error', (_name, raw, kind) => {
    expect(() => readReply(raw, Schema)).toThrow(expect.objectContaining({ kind }));
  });
});

describe('toStoryError', () => {
  it.each([
    [new Anthropic.APIUserAbortError(), 'aborted'],
    [Object.assign(new Error('x'), { name: 'AbortError' }), 'aborted'],
    [status(401), 'auth'],
    [status(403), 'auth'],
    [status(429), 'rate'],
    [new Anthropic.APIConnectionError({ message: 'offline' }), 'network'],
    [status(500), 'api'],
    [new Error('anything else'), 'api'],
  ])('classifies %o as %s', (error, kind) => {
    expect(toStoryError(error).kind).toBe(kind);
  });

  it('includes the HTTP status in the message for other API errors', () => {
    expect(toStoryError(status(529)).message).toContain('(529)');
  });
});

/** A stand-in for the SDK client at the HTTP boundary: each stream call answers with the next scripted outcome. */
function scriptedClient(beta: (RawReply | Error)[], plain: (RawReply | Error)[], ceiling: number | null | Error = 128000) {
  const calls = { beta: 0, plain: 0 };
  const sent: { max_tokens: number }[] = [];
  let lookups = 0;
  const stream = (queue: (RawReply | Error)[], key: keyof typeof calls) => (params: { max_tokens: number }) => {
    calls[key]++;
    sent.push(params);
    const next = queue.shift();
    if (!next) throw new Error(`unexpected ${key} call`);
    return { finalMessage: async () => (next instanceof Error ? Promise.reject(next) : next) };
  };
  const client = {
    beta: { messages: { stream: stream(beta, 'beta') } },
    messages: { stream: stream(plain, 'plain') },
    models: {
      retrieve: async () => {
        lookups++;
        if (ceiling instanceof Error) throw ceiling;
        return { max_tokens: ceiling };
      },
    },
  } as unknown as MessagesClient;
  return { client, calls, sent, lookups: () => lookups };
}

const request = { system: 's', user: 'u', schema: Schema, effort: 'low' as const };

describe('createAiCaller', () => {
  it('uses the refusal-fallback request when the API accepts it', async () => {
    const { client, calls } = scriptedClient([reply(), reply()], []);
    const ai = createAiCaller('key', 'model', client);
    await ai(request);
    await ai(request);
    expect(calls).toEqual({ beta: 2, plain: 0 });
  });

  it('retries without the fallback when the API rejects it, and stops offering it afterwards', async () => {
    const { client, calls } = scriptedClient([status(400)], [reply(), reply()]);
    const ai = createAiCaller('key', 'model', client);
    expect((await ai(request)).data).toEqual({ word: 'hestur' });
    await ai(request);
    expect(calls).toEqual({ beta: 1, plain: 2 });
  });

  // A story's thinking and text grow with its length; a fixed 32,000-token cap cut long and very long stories off
  // ("The reply was cut off before it finished") while the models themselves allow four times that.
  it("gives every reply the model's own output ceiling, looked up once", async () => {
    const { client, sent, lookups } = scriptedClient([reply(), reply()], [], 128000);
    const ai = createAiCaller('key', 'model', client);
    await ai(request);
    await ai(request);
    expect(sent.map((p) => p.max_tokens)).toEqual([128000, 128000]);
    expect(lookups()).toBe(1);
  });

  it('keeps the same ceiling on the request without the fallback option', async () => {
    const { client, sent } = scriptedClient([status(400)], [reply()], 64000);
    await createAiCaller('key', 'model', client)(request);
    expect(sent.map((p) => p.max_tokens)).toEqual([64000, 64000]);
  });

  it.each([
    ['the lookup fails', status(500)],
    ['the model reports no ceiling', null],
  ])('falls back to a ceiling every model accepts when %s', async (_name, ceiling) => {
    const { client, sent } = scriptedClient([reply()], [], ceiling);
    await expect(createAiCaller('key', 'model', client)(request)).resolves.toMatchObject({ data: { word: 'hestur' } });
    expect(sent[0].max_tokens).toBe(32000);
  });

  it('reports other failures as story errors without retrying', async () => {
    const { client, calls } = scriptedClient([status(401)], []);
    await expect(createAiCaller('key', 'model', client)(request)).rejects.toMatchObject({ kind: 'auth' });
    expect(calls).toEqual({ beta: 1, plain: 0 });
  });
});

describe('listClaudeModels', () => {
  /** The SDK's model list is an async iterable that pages by itself. */
  const modelsClient = (items: { id: string; display_name: string }[] | Error) =>
    ({
      models: {
        list: () =>
          (async function* () {
            if (items instanceof Error) throw items;
            yield* items;
          })(),
      },
    }) as never;

  it('lists the models the key can use, with their display names', async () => {
    const client = modelsClient([
      { id: 'claude-opus-6', display_name: 'Claude Opus 6' },
      { id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' },
    ]);
    await expect(listClaudeModels('k', client)).resolves.toEqual([
      { id: 'claude-opus-6', label: 'Claude Opus 6' },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
    ]);
  });

  it('reports a rejected key as a story error', async () => {
    await expect(listClaudeModels('bad', modelsClient(status(401)))).rejects.toMatchObject({ kind: 'auth' });
  });
});
