# Glossary

The words this codebase uses for its domain. Code, tests and reviews should use them as written here.

**Shelf**: the stories for one language pair (the language being learned and the language translations are written in) at one level. Starts with three short stories.

**Story**: one graded text on a shelf, from request to "ready". Stored with every stage's result so it can resume.

**Stage**: one of the four model passes a story goes through, in order: writing, proofreading, glossing, checking. `queued`, `ready` and `failed` are statuses, not stages.

**Gloss**: what a reader sees for one word: its meaning in context, dictionary form (lemma), grammar note and any fixed expression.

**Unread**: a story that is ready and has not been read to the end. Reaching the end of a story marks it read.

**Library**: all shelves, stories and settings on this device, together with the story queue (`src/lib/library.ts`). Storage and the model caller are adapters passed in.

**Story queue**: the Library's rule that at most two stories are made at once, in the order they were asked for; deleting a story cancels it, and it never comes back.

**Overlay**: anything on top of a screen that can be dismissed: a sheet or the word card. Escape and Android's back button close the overlay opened last (`src/lib/overlays.ts`).

**Provider**: the company whose model writes a story, Claude (Anthropic) or Gemini (Google). The selected model decides the provider, and the provider decides which API key is used (`src/lib/catalog.ts`). Each provider implements the same `AiCaller` (`src/lib/ai/caller.ts`).

**Tab sync**: how several open tabs of the web app stay in step: changes are broadcast to the other tabs, and a story being made in one tab is locked so the others leave it alone (`src/lib/tabs.ts`).
