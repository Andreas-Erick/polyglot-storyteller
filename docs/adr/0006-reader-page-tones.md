# 0006. Reader page tones: Night, Sepia and Paper

Status: accepted. Narrows the "no light theme" note in [0005](0005-one-responsive-layout.md).

## Context

0005 rejected a light theme because a second palette for every screen is a lot
to maintain. But the reader is where people spend most of their time, and long
reading sessions in daylight are tiring on a near-black page. Every e-reader
offers a light page for this. The reader is also the one screen whose colours
come almost entirely from a small set of tokens.

## Decision

The reader gets three page tones, and nothing else does: **Night** (the app's
canvas), **Sepia** and **Paper**. A swatch button in the reader bar steps
through them, and the choice is saved in settings (`pageTone`).

- `src/lib/pageTone.ts` lists the tones. `screens/reader/usePageTone.ts` sets
  `html[data-page]` while a story is open and removes it on the way out.
- `src/styles.css` overrides the shared tokens under `html[data-page='sepia']`
  and `html[data-page='paper']`. The word cards, questions and check report
  follow automatically. The quick word card stays a dark slab on both.
- The browser theme colour and the Android status bar (including icon colour)
  follow the tone, and go back to Night when the reader closes.

Each tone was checked in OKLCH for WCAG AA: body ink at 11:1 or better, soft ink
5.3:1 or better, status colours 4.5:1 or better, focus ring 3.8:1 or better.

## Alternatives rejected

- **An app-wide light theme.** Still the cost 0005 describes; the library's
  identity is the dark room with the covers as the only colour.
- **Following the system light/dark setting.** Many people keep their phone
  dark and still want a paper page for reading in daylight. It's a reading
  choice, not a system one.

## Consequences

- Reader styles must use tokens (`--ink`, `--veil`, `--accent-text`, …), not
  literal white or yellow, or they break on the light tones.
- A new token used in the reader needs a value in both tone blocks.
