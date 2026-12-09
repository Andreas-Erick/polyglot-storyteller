# Polyglot Storyteller

[![CI](https://github.com/Andreas-Erick/polyglot-storyteller/actions/workflows/ci.yml/badge.svg)](https://github.com/Andreas-Erick/polyglot-storyteller/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)

Short stories written for your level in the language you are learning.
Tap any word for its meaning in your own language; hold it for grammar,
the whole sentence and a dictionary link.

One codebase: a web app (installable PWA) for phone, tablet and desktop,
and a native Android app built with Capacitor. Stories are written by
Claude or Gemini with your own API key; there is no server.

![Library, shelf and reader on a phone](docs/screenshots/phone.png)

![The library on a desktop, with the navigation rail](docs/screenshots/desktop.png)

## What it does

- **Shelves** for each language pair and CEFR level (A1 to C2), in 50+
  languages. A new shelf starts with three short stories.
- **Graded stories** on a topic you pick, one of your interests, your own
  idea, or a surprise; four lengths from about 100 to 1,000 words.
- **Every word glossed** in context: meaning, dictionary form, grammar
  note and any fixed expression, with a dict.cc or Wiktionary link.
- **Checked twice.** An independent proofreader and an independent
  lexicographer review each story; whatever they could not verify is
  marked in the text instead of guessed.
- **Book covers** in the level's colour, with an emoji the writer picks
  for the story, or a picture painted by Gemini (Settings, "Book
  covers"; uses your Gemini key).
- **A daily reading streak**: finish a story each day to keep it going.
- **Night, Sepia or Paper** pages in the reader, with the text size you're
  comfortable with.
- **Offline reading** of finished stories, on the web and on Android.

## Goals and non-goals

Goals

- Language a learner can trust, at the level they asked for.
- Reading that feels like a book, on any screen size.
- Nothing to sign up for: open it, add a key, read.

Non-goals

- Accounts or sync between devices. The library stays on the device
  that made it ([ADR 0001](docs/adr/0001-local-first-bring-your-own-key.md)).
- Flashcards or spaced repetition. This is a reader.
- A shared server key. Each reader pays for their own tokens; the
  cost of every story is shown under it.

## How a story is made

Four model calls with separate prompts
([`src/lib/ai/prompts.ts`](src/lib/ai/prompts.ts)), each saving its
result so a story that stops half-way resumes where it stopped
([ADR 0002](docs/adr/0002-four-independent-model-passes.md)).

```mermaid
flowchart TD
  A[Author<br/>writes the story] --> P[Proofreader<br/>corrects; rereads if changed]
  P --> G[Annotator<br/>glosses every word, in parallel chunks]
  G --> C[Lexicographer<br/>checks every gloss]
  C --> R[Ready to read<br/>doubts marked in the text]
```

## Architecture

```mermaid
flowchart TD
  UI[Screens<br/>src/screens] --> L[Library<br/>queue, rules, tab sync]
  L --> S[(IndexedDB +<br/>localStorage)]
  L --> PL[Pipeline<br/>four resumable stages]
  PL --> AC{{AiCaller}}
  AC --> CL[Claude<br/>official SDK]
  AC --> GE[Gemini<br/>REST + fetch]
```

- **The library** (`src/lib/library.ts`) owns shelves, stories, settings
  and the story queue: at most two stories are made at once, a deleted
  story never comes back, and several open tabs stay in step
  ([ADR 0004](docs/adr/0004-tabs-coordinate-with-locks-and-broadcast.md)).
  Storage, the model and tab sync are passed in, so tests use memory.
- **The pipeline** (`src/lib/ai/pipeline.ts`) depends on one function,
  `AiCaller`: prompts and a Zod schema in, checked data and token usage
  out. Each provider implements it in its own module
  ([ADR 0003](docs/adr/0003-providers-behind-one-structured-call.md)).
- **One responsive layout**: a tab bar on phones, a navigation rail from
  760px, safe-area aware for the edge-to-edge Android app
  ([ADR 0005](docs/adr/0005-one-responsive-layout.md)).
- **The diagnostic log** (`src/lib/log.ts`) records boundaries only: a
  story or cover that finished or failed (with the provider's status and
  the original error and stack), storage that failed, and crashes. It
  goes to the console (logcat on Android) and to the last 200 entries on
  the device, which Settings → Troubleshooting copies for a bug report.
  API keys are masked and story text is never logged; nothing is sent
  anywhere.

## Run it

Needs Node 24 or newer (the Capacitor CLI requires it).

```bash
npm install
npm run dev        # http://localhost:5173
```

On first launch the app asks for your interests, an API key and your
first shelf. Get a key from the
[Claude Console](https://platform.claude.com/settings/keys) or
[Google AI Studio](https://aistudio.google.com/apikey). The key is
stored in the browser on that device and only sent to that provider.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run dev:phone` | Same, reachable from a phone on your Wi-Fi |
| `npm run check` | Type-check, unit tests, production build |
| `npm test` | Unit tests only |
| `npm run build` | Build into `dist/` |
| `npm run apk` | Build the Android app into `Storyteller.apk` |
| `npm run icons` | Rebuild every icon from `assets/brand/` |

`dev:phone` serves plain http, so installing and offline reading only
work from an https host or `localhost`.

## Models

Pick the provider and model in Settings. Opus and Carbon are the
defaults; cheaper models make more mistakes, especially in smaller
languages.

| Provider | Models |
|---|---|
| Claude | Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5 |
| Gemini | 4 Carbon, 4 Neon, 4 Hydrogen, 3.8 Flash, 3.5 Flash-Lite |

Providers add and retire models. **Refresh list** in Settings asks
the provider which models your key can use now: new ones appear under
"Also available" (the app shows no cost for them, as it does not know
their price), and retired ones are marked and can no longer be picked.

Claude requests opt in to the API's server-side refusal fallback: if
the chosen model declines for policy reasons, the API retries on that
model's default fallback model.

## Android app

```bash
npm run apk
```

Builds the web app, copies it into `android/` and runs Gradle. Needs
the Android SDK and JDK 21+; without `JAVA_HOME` it uses the Java that
ships with Android Studio. Copy `Storyteller.apk` to the phone and open
it to install. The signed APK of each release is attached to its
[GitHub Release](https://github.com/Andreas-Erick/polyglot-storyteller/releases).

Local builds are signed with the release key when one is configured,
so they install over a release and the other way round. Put the key in
`android/keystore.properties` (git-ignored) or in the same four
environment variables the release workflow uses; see the top of
[`scripts/build-apk.mjs`](scripts/build-apk.mjs). Without a key the
build is debug-signed, and Android will refuse to install it over a
release (or a release over it) until the app is uninstalled.

`android/` is a normal Android Studio project. After changing web code,
`npx cap sync android` copies the new build in.

## Releasing

Releases are built and published by
[`.github/workflows/release.yml`](.github/workflows/release.yml).
Bump the version and push the tag:

```bash
npm version minor          # or patch / major / 1.4.0
git push --follow-tags
```

The workflow checks that the tag matches `package.json`, runs
`npm run check`, builds the web app and a signed Android APK, verifies
the signature, and publishes a GitHub Release with the APK, the web
app as a zip and SHA-256 checksums. The Android `versionCode` comes
from the version (1.4.2 becomes 10402), so every release installs over
the previous one.

The APK is signed with a release key held in four repository secrets:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. To try the workflow
without publishing, run it by hand from the Actions tab: it uploads
the files as a workflow artifact instead.

## Install as a web app

Build with `npm run build` and put `dist/` on any static https host
(GitHub Pages, Netlify, Cloudflare Pages). The build uses relative
paths, so it works from any folder. Then choose "Add to Home screen"
or "Install app" in the browser.

## Project layout

```text
src/
  components/   AppShell (tab bar / rail),
                key field, shared parts
  lib/          library, storage, catalogue,
                languages, tab sync
  lib/ai/       caller interface, Claude,
                Gemini, prompts, schemas,
                pipeline
  screens/      Home, Shelf, Composer,
                Reader, Settings, Onboarding
  styles.css    the whole design
tests/          unit tests (Vitest)
docs/adr/       architecture decisions
android/        Capacitor Android project
```

## Testing

`npm run check` runs in CI on every push. The tests drive real modules
through their seams rather than mocking internals:

- the pipeline and library against a fake model that answers the real
  prompts with schema-valid replies;
- the Claude and Gemini callers at their HTTP boundary (scripted SDK
  stream and `fetch`): refusals, truncation, rate limits, retries;
- one storage contract run against both IndexedDB and the in-memory
  fake, so the fake cannot drift;
- races: deleting a story mid-way, late replies after a failure,
  erasing during a reply, and two tabs at once.

## Notes

- dict.cc only pairs German or English with another language. For
  other pairs the link opens the English dictionary for the language
  being learned; for languages dict.cc lacks it opens Wiktionary.
- The words this codebase uses (shelf, story, stage, gloss, overlay)
  are defined in [GLOSSARY.md](GLOSSARY.md).

## License

[MIT](LICENSE)
