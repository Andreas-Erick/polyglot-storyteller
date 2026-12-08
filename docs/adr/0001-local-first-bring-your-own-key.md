# 0001. Local-first, bring your own key, no backend

Status: accepted

## Context

The app writes stories with large language models. Someone has to pay for the
tokens and hold the API key. The audience is individual learners, often
reading offline on a phone.

## Decision

There is no server. The library lives in IndexedDB, settings and keys in
`localStorage`, on the device that made them (`src/lib/db.ts`). The reader
pastes their own Claude or Gemini key, and the browser calls the provider
directly. Finished stories carry everything needed to read them, so reading
works offline.

## Alternatives rejected

- **A backend that holds one key.** Needs accounts, billing, abuse limits
  and hosting for a single-user tool, and puts every reader's text on a
  server.
- **Sync across devices.** Needs the same backend; the brief is one device.

## Consequences

- No accounts, no hosting cost, nothing to breach.
- The key sits in browser storage. That is acceptable for a key the reader
  owns, but it means any script on the origin could read it, so the app
  loads no third-party scripts.
- A library cannot move between devices, and clearing site data deletes it.
  The app asks the browser for persistent storage to make eviction unlikely.
