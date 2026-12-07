# Skola

A local-first flashcard app for written answers. You type your answer, reveal the card's answer and compare. Scheduling uses [FSRS](https://github.com/open-spaced-repetition/ts-fsrs). It runs in the browser and as a Mac app, and syncing between devices is optional.

![Start view](docs/screenshots/start.png)

![Review](docs/screenshots/review.png)

![Cards](docs/screenshots/cards.png)

## What it does

- Review with a typed answer, or a spoken one in the Mac app. Past answers are kept with the card.
- Cards carry nested tags such as `physiology/kidney`. An exam is a tag with a date, and its cards are scheduled to be well remembered by that day.
- Capture, split and edit cards in Markdown, with images.
- Show the closest existing card while you write one, to catch near-duplicates.
- Back up everything to one JSON file, and import it again.
- Seven languages: English, German, Spanish, French, Norwegian, Portuguese and Swedish.

The design is documented in [principles](docs/principles.md), based on Wozniak's twenty rules of formulating knowledge. In short: suggestions are one quiet line and never block, and there are no streaks or points.

## How local-first is set up

All data lives in IndexedDB, through Dexie. Nothing needs a network after the first load; a service worker caches the app itself.

- **Events.** Every change is an event: a card created, edited or reviewed, an exam set, a setting changed. Events are only appended.
- **Cards.** A card is the fold of its events. The `cards` table is a cache that can be rebuilt from the log at any time.
- **One way in and out.** The UI writes through `src/lib/actions.ts` and reads through `src/lib/db/queries.ts`.
- **Sync.** Each local event starts unsynced. The client pushes unsynced events to the server and pulls new ones by a cursor. Event ids make retries safe. Pulled events are merged in time order and the affected cards are rebuilt. Settings and exams travel in the same log.
- **Server.** The same SvelteKit app built with the Node adapter. It stores events and images in SQLite, one user, one bearer token. It never interprets events. It can optionally call Gemini to check typed answers and suggest tags, which needs an API key. See [self-hosting](docs/self-hosting.md) and [sync](docs/sync.md).

## Stack

- SvelteKit 3 and Svelte 5, TypeScript, client-only (no SSR)
- Dexie for IndexedDB, `ts-fsrs` for scheduling
- TipTap for the card editor, Paraglide for translations
- Tauri 2 for the Mac app, with Swift for on-device embeddings, haptics and trackpad input
- Node `node:sqlite` on the server
- Vitest, ESLint, Prettier

## Develop

Needs Node and pnpm. The Mac app also needs Rust and Xcode.

```sh
pnpm install
pnpm dev
```

```sh
pnpm check         # types
pnpm lint          # prettier and eslint
pnpm test          # unit tests
pnpm build         # node server build
pnpm build:static  # static build
pnpm tauri dev     # Mac app against the dev server
```

`scripts/install-mac.sh` builds the Mac app and installs it. `scripts/release.sh` releases from a tag.

Developer mode, under Settings → General, adds a Developer pane. It links to a seed tool that fills a throwaway database with synthetic cards. The tool exists only under `pnpm dev`.

## Layout

```
src/lib/core      events, scheduling, exams; no UI
src/lib/db        Dexie schema, writes, queries
src/lib/server    sync server code
src/routes        pages and the sync API
src-tauri         Mac app
messages          translations
docs              principles, sync, self-hosting
```
