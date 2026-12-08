# 0002. Four independent model passes, each resumable

Status: accepted

## Context

A learner memorises what they read and cannot tell an error from correct
language. One model call that writes and translates a story in one go makes
mistakes nobody catches, most often in smaller languages.

## Decision

A story goes through four calls with separate prompts
(`src/lib/ai/prompts.ts`):

1. the author writes;
2. a proofreader that sees only the text corrects it, and reads again if it
   changed anything;
3. an annotator glosses every word, in parallel chunks of about 150 words;
4. a lexicographer checks every gloss and translation.

Whatever a checker cannot verify is shown to the reader as doubtful instead
of being guessed. Every stage saves its result on the story
(`src/lib/ai/pipeline.ts`), and each stage only does the work still missing,
so a story that fails half-way resumes without paying again.

## Alternatives rejected

- **One call.** Cheapest, but no independent check.
- **Self-review in the same conversation.** The model defends its own
  output; a fresh context with only the text catches more.

## Consequences

- About four times the tokens of a single call; the cost is shown under
  every story.
- Replies are structured (JSON Schema), so numbering mistakes are dropped or
  re-asked instead of corrupting a story. Late replies after a failure are
  ignored, so they cannot overwrite the saved state.
