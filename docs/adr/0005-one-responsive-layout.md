# 0005. One responsive layout for phone, tablet and desktop

Status: accepted

## Context

The first design was a desktop page of rounded colour panels squeezed onto
phones. On a phone it read as a website shrunk to fit. Native reading apps
put content straight on one canvas, mark sections with headings and thin
lines, and let the book covers carry the colour.

## Decision

One set of screens for every size, designed phone-first: a dark canvas,
Literata headings, highlighter yellow as the only accent, and a tab bar at
the bottom. From 760px wide the tab bar becomes a navigation rail on the
left, content is centred at a reading width, and cover rows become grids
(`src/styles.css`, last section). Every edge respects the safe-area insets
(the Android app draws edge to edge), and hover effects apply only with a
real pointer, so tablets behave like touch devices.

## Alternatives rejected

- **Separate phone and desktop screens.** Two layouts to keep in step for
  every feature.
- **A light theme as well.** A second palette to maintain; the dark reading
  room is the identity. The reader's text size stays adjustable. (The reader
  alone later gained Sepia and Paper pages: see [0006](0006-reader-page-tones.md).)

## Consequences

- Each screen is written once; size differences are CSS.
- Wide screens show more covers per row rather than larger panels.
