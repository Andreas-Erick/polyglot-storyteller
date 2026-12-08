# Polyglot Storyteller

Graded stories in the language you are learning. Every word can be tapped for its meaning in your own language; hold a word for grammar, the whole sentence and a dict.cc link.

One codebase: a web app (PWA) for the browser and desktop, and a native Android app (APK) built with Capacitor.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
```

On first launch the app asks for your interests, your Claude API key and your first shelf. The key is stored in the browser on that device and is only ever sent to the Claude API.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on this computer |
| `npm run dev:phone` | Same, reachable from a phone on the same Wi-Fi (plain http, so no install or offline mode) |
| `npm test` | Unit tests (tokeniser, dictionary links, prompts, the Claude client, the pipeline and the library against a fake model, and one storage contract run against both IndexedDB and the in-memory fake) |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Serve the built app locally |
| `npm run apk` | Build the Android app into `Storyteller.apk` |

## Android app (APK)

```bash
npm run apk
```

This builds the web app, copies it into `android/` and runs Gradle. It needs the Android SDK and a JDK 21+; if `JAVA_HOME` is not set it uses the Java bundled with Android Studio. Copy `Storyteller.apk` to the phone and open it to install (Android asks you to allow installs from that source once). It is a debug-signed build, fine for sideloading; the Play Store would need a release signing key.

`android/` is a normal Android Studio project: open it there to run on a device or change the icon and name. After changing web code, `npx cap sync android` copies the new build in.

## Installing as a web app

Installing as an app and offline reading need https. Build with `npm run build` and put the `dist/` folder on any static host (GitHub Pages, Netlify, Cloudflare Pages, your own server). The build uses relative paths, so it works from any folder. Then open the address on the phone and choose "Add to Home screen".

The library lives in the browser of the device where it was made. There is no account and no sync between devices.

## How a story is made

Four separate model calls, each with its own prompt (`src/lib/ai/prompts.ts`):

1. **Author** writes the story for the shelf's language, CEFR level, length and topic.
2. **Proofreader**, an independent pass that only sees the finished text, corrects grammar, spelling, word choice, naturalness, level and facts. If it changed anything, it reads the corrected text once more.
3. **Annotator** translates every word in context and gives its dictionary form, a grammar note and any fixed expression it belongs to. Long stories are split into chunks that run in parallel.
4. **Lexicographer** checks every annotation and sentence translation and corrects the wrong ones.

Whatever a checker could not verify is marked in the story (a dotted underline on a word, a question mark after a sentence), and the report at the end of each story lists what was corrected, the checker's confidence, and the tokens used.

Each stage saves its result, so a story that stops half-way (lost connection, rate limit, closed tab) resumes from where it stopped.

## Layout

```
src/lib/ai/prompts.ts    the four prompts
src/lib/ai/schemas.ts    the shape of each model reply
src/lib/ai/pipeline.ts   write -> proofread -> annotate -> check, resumable
src/lib/ai/client.ts     Claude API calls (official SDK, streamed, structured output)
src/lib/catalog.ts       levels, lengths, standard topics, models
src/lib/languages.ts     languages and their dict.cc codes
src/lib/dictionary.ts    dict.cc links (Wiktionary where dict.cc has no dictionary)
src/lib/library.ts       shelves, stories, settings and the story queue; storage and model are passed in
src/lib/store.ts         the app's library: IndexedDB storage and the Claude caller
src/lib/db.ts            IndexedDB (library) and localStorage (settings)
src/lib/status.ts        what a story's status means: unread, in progress, stage, progress
src/lib/overlays.ts      sheets and the word card; Escape and Android back close the top one
src/components/AppShell.tsx  the frame: tab bar on a phone, navigation rail on a wider screen; owns the New story and Add a language sheets
src/screens/             Onboarding, Home, ShelfScreen, Composer (the New story sheet), Reader, SettingsScreen
src/screens/reader/      word gestures (tap / hold) and word-card placement
src/styles.css           one dark design for every screen size; the rail layout is the last section
assets/brand/            logo and icon sources; `npm run icons` builds every icon from them
```

## Notes

- Default model is Claude Opus 5.5; Settings offers Fable 5.2, Sonnet 5.5 and Haiku 5.5.
- dict.cc only pairs German or English with another language. For other pairs the link opens the English dictionary for the language being learned; for languages dict.cc does not cover (Japanese, Arabic, …) it opens Wiktionary.
- Requests opt in to the API's server-side refusal fallback: if the chosen model declines a request for policy reasons, the API retries it on that model's default fallback model.
