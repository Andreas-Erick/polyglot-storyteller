import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AuthorSchema, GlossCheckSchema, GlossSchema, ProofSchema } from '../src/lib/ai/schemas';
import { COVER_MODEL, createGeminiCaller, drawGeminiCover, geminiSchema, listGeminiModels, readGeminiReply, verifyGeminiKey, type FetchLike, type GeminiReply } from '../src/lib/ai/gemini';

const Schema = z.object({ word: z.string() });

function reply(over: Partial<GeminiReply> = {}): GeminiReply {
  return {
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"word":"hestur"}' }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30 },
    ...over,
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const apiError = (status: number, message: string, reason = '') =>
  json(status, { error: { code: status, message, status: 'ERR', details: reason ? [{ reason }] : [] } });

/** A stand-in for fetch: answers each request with the next scripted response and records what was sent. */
function scriptedFetch(...responses: (Response | Error)[]) {
  const requests: { url: string; init: RequestInit; body: Record<string, any> }[] = [];
  const fetch: FetchLike = async (url, init) => {
    requests.push({ url, init, body: init.body ? JSON.parse(String(init.body)) : {} });
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, requests };
}

const noWait = async () => {};
const request = { system: 'You write stories.', user: 'Write one.', schema: Schema, effort: 'high' as const };

describe('geminiSchema', () => {
  const SUPPORTED = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'prefixItems', 'minItems', 'maxItems', 'enum', 'format', 'minimum', 'maximum', 'anyOf', 'title', 'description']);

  function keywords(node: unknown, out: Set<string>, inProperties = false): Set<string> {
    if (Array.isArray(node)) node.forEach((n) => keywords(n, out));
    else if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (!inProperties) out.add(key);
        keywords(value, out, key === 'properties' && !inProperties);
      }
    }
    return out;
  }

  it.each([
    ['AuthorSchema', AuthorSchema],
    ['ProofSchema', ProofSchema],
    ['GlossSchema', GlossSchema],
    ['GlossCheckSchema', GlossCheckSchema],
  ])('turns %s into JSON Schema that uses only keywords Gemini supports, keeping every field required', (_name, schema) => {
    const converted = geminiSchema(schema);
    for (const key of keywords(converted, new Set())) expect(SUPPORTED, key).toContain(key);
    expect(converted).toMatchObject({ type: 'object', additionalProperties: false });
    expect([...(converted.required as string[])].sort()).toEqual(Object.keys(converted.properties as object).sort());
  });
});

describe('readGeminiReply', () => {
  it('parses the JSON text and counts thinking as output', () => {
    expect(readGeminiReply(reply(), Schema)).toEqual({ data: { word: 'hestur' }, usage: { input: 100, output: 50 } });
  });

  it('skips thought parts and joins the rest', () => {
    const parts = [{ text: 'thinking…', thought: true }, { text: '{"word":' }, { text: '"kaffi"}' }];
    expect(readGeminiReply(reply({ candidates: [{ finishReason: 'STOP', content: { parts } }] }), Schema).data).toEqual({ word: 'kaffi' });
  });

  it.each([
    ['a blocked prompt', reply({ promptFeedback: { blockReason: 'SAFETY' } }), 'refusal'],
    ['a reply stopped for safety', reply({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: '{"word":"x"}' }] } }] }), 'refusal'],
    ['a cut-off reply, even when its text happens to parse', reply({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"word":"x"}' }] } }] }), 'truncated'],
    ['no candidate at all', reply({ candidates: [] }), 'invalid'],
    ['JSON of the wrong shape', reply({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"other":1}' }] } }] }), 'invalid'],
  ])('turns %s into a story error', (_name, raw, kind) => {
    expect(() => readGeminiReply(raw, Schema)).toThrow(expect.objectContaining({ kind }));
  });
});

describe('createGeminiCaller', () => {
  it('sends the prompts, the reply schema and the thinking level, with the key in a header and not the URL', async () => {
    const { fetch, requests } = scriptedFetch(json(200, reply()));
    const result = await createGeminiCaller('secret-key', 'gemini-4-carbon', { fetch, sleep: noWait })(request);

    expect(result.data).toEqual({ word: 'hestur' });
    const [sent] = requests;
    expect(sent.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-carbon:generateContent');
    expect(sent.url).not.toContain('secret-key');
    expect((sent.init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret-key');
    expect(sent.body.systemInstruction.parts[0].text).toBe('You write stories.');
    expect(sent.body.contents[0].parts[0].text).toBe('Write one.');
    expect(sent.body.generationConfig).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object', properties: { word: { type: 'string' } } },
      thinkingConfig: { thinkingLevel: 'high' },
    });
  });

  // Thinking counts towards the output limit. A fixed 32,000 cut long stories off; left unset, Gemini allows the
  // model's own ceiling.
  it("leaves the output limit at the model's own ceiling", async () => {
    const { fetch, requests } = scriptedFetch(json(200, reply()));
    await createGeminiCaller('k', 'gemini-4-carbon', { fetch, sleep: noWait })(request);
    expect(requests[0].body.generationConfig).not.toHaveProperty('maxOutputTokens');
  });

  it('retries a rate-limited request and then succeeds', async () => {
    const { fetch, requests } = scriptedFetch(apiError(429, 'Resource exhausted'), apiError(503, 'Overloaded'), json(200, reply()));
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).resolves.toMatchObject({ data: { word: 'hestur' } });
    expect(requests).toHaveLength(3);
  });

  it('gives up on a rate limit after three retries, with a clear message', async () => {
    const { fetch, requests } = scriptedFetch(...Array.from({ length: 4 }, () => apiError(429, 'Resource exhausted')));
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).rejects.toMatchObject({ kind: 'rate' });
    expect(requests).toHaveLength(4);
  });

  it('drops the thinking setting when the model rejects it, and leaves it out of later calls', async () => {
    const { fetch, requests } = scriptedFetch(apiError(400, 'thinking_level is not supported for this model'), json(200, reply()), json(200, reply()));
    const ai = createGeminiCaller('k', 'm', { fetch, sleep: noWait });
    await ai(request);
    await ai(request);
    expect(requests.map((r) => 'thinkingConfig' in r.body.generationConfig)).toEqual([true, false, false]);
  });

  it.each([
    ['a rejected key', apiError(400, 'API key not valid. Please pass a valid API key.', 'API_KEY_INVALID'), 'auth'],
    ['a forbidden model', apiError(403, 'Permission denied'), 'auth'],
    ['an unknown model', apiError(404, 'models/x is not found'), 'auth'],
    ['any other bad request', apiError(400, 'Request contains an invalid argument.'), 'api'],
  ])('reports %s as a story error without retrying', async (_name, response, kind) => {
    const { fetch, requests } = scriptedFetch(response);
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).rejects.toMatchObject({ kind });
    expect(requests).toHaveLength(1);
  });

  it('reports an unreachable server as a network error', async () => {
    const { fetch } = scriptedFetch(new TypeError('Failed to fetch'));
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).rejects.toMatchObject({ kind: 'network' });
  });

  it('reports a cancelled request as aborted', async () => {
    const { fetch } = scriptedFetch(new DOMException('The user aborted a request.', 'AbortError'));
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('verifyGeminiKey', () => {
  it('accepts a key that can see the model', async () => {
    const { fetch, requests } = scriptedFetch(json(200, { name: 'models/gemini-4-carbon' }));
    await expect(verifyGeminiKey('k', 'gemini-4-carbon', { fetch })).resolves.toBeUndefined();
    expect(requests[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-carbon');
  });

  it('explains a rejected key', async () => {
    const { fetch } = scriptedFetch(apiError(400, 'API key not valid.', 'API_KEY_INVALID'));
    await expect(verifyGeminiKey('bad', 'gemini-4-carbon', { fetch })).rejects.toMatchObject({ kind: 'auth', message: expect.stringMatching(/Gemini API key was rejected/) });
  });
});

describe('listGeminiModels', () => {
  const model = (name: string, methods = ['generateContent'], displayName = name) => ({ name: `models/${name}`, displayName, supportedGenerationMethods: methods });

  it('lists the text models across pages, leaving out image, speech and embedding models', async () => {
    const { fetch, requests } = scriptedFetch(
      json(200, { models: [model('gemini-4-carbon', ['generateContent'], 'Gemini 4 Carbon'), model('gemini-embedding-2', ['embedContent'])], nextPageToken: 'p2' }),
      json(200, { models: [model('gemini-4-neon'), model('gemini-3-pro-image'), model('gemini-3.6-flash-tts'), model('gemma-4-27b')] }),
    );
    await expect(listGeminiModels('k', { fetch })).resolves.toEqual([
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon' },
      { id: 'gemini-4-neon', label: 'gemini-4-neon' },
    ]);
    expect(requests[1].url).toContain('pageToken=p2');
    expect(requests.every((r) => (r.init.headers as Record<string, string>)['x-goog-api-key'] === 'k')).toBe(true);
  });

  it('explains a rejected key', async () => {
    const { fetch } = scriptedFetch(apiError(400, 'API key not valid.', 'API_KEY_INVALID'));
    await expect(listGeminiModels('bad', { fetch })).rejects.toMatchObject({ kind: 'auth' });
  });
});

describe('drawGeminiCover', () => {
  const png = btoa(String.fromCharCode(137, 80, 78, 71));
  const draft = btoa('draft');
  const pictureReply = (parts: unknown[], over: Record<string, unknown> = {}) =>
    json(200, { candidates: [{ finishReason: 'STOP', content: { parts } }], ...over });

  it('asks the picture model for a portrait image only, and returns the finished picture, not a draft', async () => {
    const { fetch, requests } = scriptedFetch(
      pictureReply([{ text: 'Here is your cover.' }, { inlineData: { mimeType: 'image/jpeg', data: draft }, thought: true }, { inlineData: { mimeType: 'image/png', data: png } }]),
    );
    const image = await drawGeminiCover('key', 'A lighthouse.', { fetch, sleep: noWait });

    expect(image).toEqual({ mimeType: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) });
    expect(requests[0].url).toContain(`/models/${COVER_MODEL}:generateContent`);
    expect(requests[0].body.generationConfig).toEqual({ responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } });
    expect(new Headers(requests[0].init.headers).get('x-goog-api-key')).toBe('key');
  });

  it('retries a rate limit, and says so plainly when the picture is refused or missing', async () => {
    const retried = scriptedFetch(apiError(429, 'slow down'), pictureReply([{ inlineData: { mimeType: 'image/png', data: png } }]));
    await expect(drawGeminiCover('key', 'x', { fetch: retried.fetch, sleep: noWait })).resolves.toMatchObject({ mimeType: 'image/png' });

    const refused = scriptedFetch(json(200, { candidates: [{ finishReason: 'IMAGE_SAFETY' }] }));
    await expect(drawGeminiCover('key', 'x', { fetch: refused.fetch, sleep: noWait })).rejects.toMatchObject({ kind: 'refusal' });

    const textOnly = scriptedFetch(pictureReply([{ text: 'I cannot draw that.' }]));
    await expect(drawGeminiCover('key', 'x', { fetch: textOnly.fetch, sleep: noWait })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('names the picture model when the key cannot use it', async () => {
    const { fetch } = scriptedFetch(apiError(404, 'not found'));
    await expect(drawGeminiCover('key', 'x', { fetch, sleep: noWait })).rejects.toThrow(COVER_MODEL);
  });
});

describe('Gemini quota errors', () => {
  /** A 429 shaped like Google's: the message, then QuotaFailure and RetryInfo details. */
  const quotaError = (quotaId: string, limit: string, retryDelay = '36s') =>
    json(429, {
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        message:
          'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n' +
          `* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: ${limit}, model: ${COVER_MODEL}`,
        details: [
          { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId, quotaValue: limit }] },
          { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
        ],
      },
    });

  it('stops at once and explains billing when the key has no picture quota at all (limit 0)', async () => {
    const { fetch, requests } = scriptedFetch(quotaError('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '0'));
    const failure = drawGeminiCover('key', 'x', { fetch, sleep: noWait });
    await expect(failure).rejects.toMatchObject({ kind: 'setup' });
    await expect(drawGeminiCover('key', 'x', { fetch: scriptedFetch(quotaError('PerDay', '0')).fetch, sleep: noWait })).rejects.toThrow(/billing/);
    // Retrying cannot help, so it is not retried.
    expect(requests).toHaveLength(1);
  });

  it('does not retry a used-up daily quota, and quotes what Google said', async () => {
    const { fetch, requests } = scriptedFetch(quotaError('GenerateRequestsPerDayPerProjectPerModel', '100'));
    await expect(drawGeminiCover('key', 'x', { fetch, sleep: noWait })).rejects.toThrow(/Today's Gemini quota for pictures.*Quota exceeded for metric/);
    expect(requests).toHaveLength(1);
  });

  it("waits as long as Google asks before retrying a per-minute limit, up to a minute", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);
    const ok = json(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: btoa('png') } }] } }] });
    const { fetch } = scriptedFetch(quotaError('GenerateRequestsPerMinutePerProjectPerModel', '10', '36s'), quotaError('PerMinute', '10', '300s'), ok);
    await expect(drawGeminiCover('key', 'x', { fetch, sleep })).resolves.toMatchObject({ mimeType: 'image/png' });
    expect(waits).toEqual([36_000, 60_000]);
  });

  it('gives story models the same diagnosis, with advice about the model setting', async () => {
    const { fetch } = scriptedFetch(quotaError('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '0'));
    await expect(createGeminiCaller('k', 'm', { fetch, sleep: noWait })(request)).rejects.toThrow(/no quota for this model.*pick another model/);
  });
});
