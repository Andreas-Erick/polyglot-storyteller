# 0003. Providers behind one structured call

Status: accepted

## Context

Readers want to choose between Claude and Gemini. The two APIs differ in
transport, structured-output format, thinking settings, errors and usage
fields.

## Decision

The pipeline depends on one function type, `AiCaller`
(`src/lib/ai/caller.ts`): system prompt, user message, a Zod schema and an
effort level in; parsed data and token usage out. Each provider implements
it in its own module and turns its errors into `StoryError`s written for the
reader:

- `client.ts` uses the official Anthropic SDK (streaming, structured output,
  server-side refusal fallback);
- `gemini.ts` calls the REST API with plain `fetch`: no SDK download, the key
  in a header rather than the URL, and the Zod schema reduced to the JSON
  Schema keywords Gemini supports.

`ai/providers.ts` maps each provider to its `connect`, `verify` and
`listModels`, loaded on demand. The Library receives that registry and is the
only caller of it. A story remembers its model, and the model decides the
provider and the key (`catalog.ts`).

## Alternatives rejected

- **A multi-provider SDK.** A large dependency for two providers, and it
  hides the parts that matter here (refusals, truncation, usage).
- **Branching on the provider inside the pipeline.** Spreads provider details
  through the core and makes tests depend on both.

## Consequences

- The pipeline and library are tested against a fake `AiCaller`; each
  provider is tested at its HTTP boundary with a scripted client or `fetch`.
- A new provider is one module, one registry entry and its catalogue rows.
- Prompts are shared, so a prompt change applies to every provider at once.
