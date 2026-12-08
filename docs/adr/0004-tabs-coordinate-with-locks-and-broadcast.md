# 0004. Tabs coordinate with Web Locks and BroadcastChannel

Status: accepted

## Context

On load, the library marks stories that were being made as stopped, because
the tab that made them is gone. With the web app open in two tabs that rule
was wrong: the second tab marked the first tab's running story stopped,
offered "Try again", and making it again paid twice. Settings saved in one
tab could also be overwritten by the other tab's older copy.

## Decision

The library talks to other tabs through a small port, `TabSync`
(`src/lib/library.ts`), with a browser adapter in `src/lib/tabs.ts`:

- a **Web Lock** is held on each story while it is made, and on load a story
  whose lock is held elsewhere is left alone;
- a **BroadcastChannel** carries story, shelf, settings and erase changes;
  the receiving tab updates its state without saving again.

Without either API the library behaves as the only tab, as before.

## Alternatives rejected

- **Leader election** (one tab makes every story). More moving parts, and
  closing the leader stalls the others.
- **Heartbeat timestamps on stories.** Guesswork about timing, and extra
  writes on every update.

## Consequences

- Locks are released by the browser when a tab closes or crashes, so a story
  is never stuck "in progress" forever.
- Tested with an in-memory bus and shared locks (`tests/library.test.ts`).
