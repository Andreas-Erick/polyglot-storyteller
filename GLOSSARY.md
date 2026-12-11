# Glossary

The words this codebase uses for its domain. Code, tests and reviews should use them as written here.

**Shelf**: the stories for one language pair (the language being learned and the language translations are written in) at one level. Starts with three short stories.

**Story**: one graded text on a shelf, from request to "ready". Stored with every stage's result so it can resume.

**Stage**: one of the four model passes a story goes through, in order: writing, proofreading, glossing, checking. The order is `STAGES` in `src/lib/types.ts`; glossing and checking report progress. `queued`, `ready` and `failed` are statuses, not stages.

**Gloss**: what a reader sees for one word: its meaning in context, dictionary form (lemma), grammar note and any fixed expression.

**Unread**: a story that is ready and has not been read to the end. Reaching the end of a story marks it read.

**Reading**: where the reader stands with a ready story: *new* (unread), *read* (read once or a few times, with more to get from it) or *completed* (they got everything out of it). Reaching the end makes a story read; completed is only ever chosen by the reader, at the end of the story or from the shelf.

**Reading streak**: the number of days in a row, ending today or yesterday, on which the reader reached the end of at least one story (rereading counts). Days follow the device's local midnight; the run breaks after a whole day without a story (`src/lib/streak.ts`).

**Quiz**: comprehension questions about a ready story, in the language being learned with a translation, each with a short model answer. Written by one model call only when the reader asks, at the end of the story; not a stage. The reader answers on their own and judges themselves; the app grades nothing and keeps no answers.

**Library**: all shelves, stories and settings on this device, together with the story queue (`src/lib/library.ts`). Storage, tab sync and the provider registry are adapters passed in; screens save keys and refresh model lists through the Library, never through a provider directly.

**Story queue**: the Library's rule that at most two stories are made at once, in the order they were asked for; deleting a story cancels it, and it never comes back. Cover pictures (one at a time) and quizzes run through the same kind of queue, so deleting a story cancels those too.

**Overlay**: anything on top of a screen that can be dismissed: a sheet or the word card. Escape and Android's back button close the overlay opened last (`src/lib/overlays.ts`).

**Provider**: the company whose model writes a story, Claude (Anthropic) or Gemini (Google). The selected model decides the provider, and the provider decides which API key is used (`src/lib/catalog.ts`). Each provider implements the same `AiCaller` (`src/lib/ai/caller.ts`).

**Tab sync**: how several open tabs of the web app stay in step: changes are broadcast to the other tabs, and a story being made in one tab is locked so the others leave it alone (`src/lib/tabs.ts`).
