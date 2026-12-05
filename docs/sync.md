# Brief: add sync to Skola

You are adding sync between devices to Skola, a single-user, offline-first flashcard app. Read this whole brief before writing code. Work in small steps and stop after each one for a review. **Do not commit**: the owner reviews the work untracked.

## What exists

- **Stack:** SvelteKit 3, Svelte 5 (runes only), TypeScript, Dexie 4 (IndexedDB), pnpm. `ssr = false` in `src/routes/+layout.ts`; the app is a client-only SPA.
- **Data is event-sourced.** Every change is an event (`card_created`, `card_reviewed`, `answer_chosen`, `card_edited`). `applyEvent(card, event)` in `src/lib/core/project.ts` folds events into a `Card`. Event types are in `src/lib/core/types.ts`.
- **Dexie schema** (`src/lib/db/schema.ts`, currently version 2):
  - `events: 'id, cardId, synced'`: every event, with `synced: 0 | 1`. Every local event is written with `synced: 0`, and nothing reads that flag yet. It was added for this job.
  - `cards`: the folded state, a cache that can always be rebuilt from `events`.
  - `meta: 'key'`: a key-value table (`getMeta`/`setMeta` in `src/lib/db/meta.ts`), unused so far. Put the sync cursor and settings here.
  - `images: 'id'`: `{ id, blob, createdAt }`. Card text refers to images as `![](image:<id>)` (see `imageIds` in `src/lib/markdown.ts`).
- **The only write path** is `src/lib/actions.ts`, which calls `writeEvent` in `src/lib/db/write.ts`. **The only read path** is `src/lib/db/queries.ts`. Keep it that way: sync code goes in its own module, but UI components still only import from `actions.ts` and `queries.ts`.
- **Service worker:** `src/service-worker/index.ts`. It only answers page loads and precached files, so `/api/*` requests already go straight to the network. Keep it that way: never cache API responses.
- **Settings page:** `src/routes/settings/+page.svelte` has Storage and Clean up sections. Add a Sync section there.

## Decisions to confirm with the owner before starting

The project rule is **no new dependencies without asking**. These need answers first:

1. **Where the server runs.** Recommended: SvelteKit `+server.ts` routes under `src/routes/api/` in this same app, built with `@sveltejs/adapter-node` (a new dependency) instead of `adapter-auto`. The alternative is a separate small server.
2. **Server storage.** Recommended: SQLite via Node's built-in `node:sqlite` (no dependency; it works on this machine's Node 22 but prints an "experimental" warning), with images stored as files on disk. The alternative is `better-sqlite3` (a dependency).
3. **Auth.** Recommended for a single user: one long random token from an environment variable (`SKOLA_SYNC_TOKEN`), sent as `Authorization: Bearer …`. The user pastes the server URL and token into Settings.

## Design

### Server API (append-only log)

- `POST /api/events`, body `{ events: CardEvent[] }`. Insert each event and ignore ones whose `id` already exists, so retries are safe. The server gives every new row an increasing `seq`. Respond `{ accepted: string[] }` with every id that is now stored, including duplicates.
- `GET /api/events?after=<seq>&limit=500` returns `{ events: CardEvent[], cursor: number, more: boolean }`, ordered by `seq`. Here `cursor` is the highest `seq` returned.
- `PUT /api/images/:id` (raw body, `Content-Type` of the image) and `GET /api/images/:id`. Make PUT idempotent.
- Every route checks the bearer token and answers 401 if it's wrong. The server never interprets events; it only stores and returns them.

### Client (`src/lib/sync.ts`, new)

- **Push:** read `events.where('synced').equals(0)` sorted by `at`, then POST them in batches of at most 500. Mark the returned ids `synced: 1`. Do the same for images whose `synced` is 0: PUT each blob, then mark it synced.
- **Pull:** read `syncCursor` from `meta` (default 0) and GET pages until `more` is false. For each page, in one Dexie transaction over `events`, `cards` and `meta`:
  - add events whose id isn't stored yet, with `synced: 1`
  - collect the affected `cardId`s and rebuild those cards (see below)
  - save the new cursor

  Your own events come back from the server too; the id check skips them.

- **Rebuilding a card:** load all its events, sort by `(at, id)` so every device gets the same order, and fold them with `applyEvent` starting from `undefined`. Put the result into `cards`. Remote events can arrive out of order, so never apply them one by one onto the cached card. Add `rebuildCard(cardId)` next to `writeEvent` in `src/lib/db/write.ts`.
- **Images after a pull:** scan new events (prompts, answers) with `imageIds` and download any image not stored locally. If a download fails, leave it for the next sync; `Markdown.svelte` already renders nothing for a missing image.
- **When to sync:** on app start, on the window `online` event, when the page becomes visible again, about 2 seconds after any local write (debounced), and from a "Sync now" button. Only one sync may run at a time. Never block the UI on the network: all writes stay local-first, as now.
- **Errors:** a failed sync leaves everything marked unsynced and simply tries again next time. Store `lastSyncedAt` and the last error message in `meta`.
- **Settings section:** fields for server URL and token, "Sync now", "Last synced …", the last error if there is one, and the number of events waiting to sync.

### Schema change (Dexie version 3)

- `images: 'id, synced'`. An `upgrade()` sets `synced: 0` on existing images so they get uploaded.
- `removeUnusedImages` in `actions.ts` only deletes images locally. Keep it that way for now; note in Settings that cleanup only affects this device.

### Edge cases to cover

- **Clock skew:** `at` comes from each device's clock. That's acceptable for one user; don't try to fix it.
- **Timestamp ties:** `actions.ts` makes `at` strictly increasing within one session only, so two devices can produce the same `at`. The `(at, id)` sort settles ties deterministically.
- **Missing card:** an event for a card whose `card_created` isn't stored locally yet makes `applyEvent` throw. Rebuild must skip such a card, keep its events and try again after the next pull.
- **Proxies:** Svelte `$state` proxies can't be stored in IndexedDB. Copy arrays and objects before writing (see `createCard`).
- **The `synced` field:** it must never be sent to the server.

## House rules (from the owner)

- Svelte 5 runes only (`$state`, `$derived`, `$props`, `$effect`). No `export let`, no `$:`.
- Imports use `#lib/...` **with the `.ts` extension** in `.svelte` files (`#lib/db/queries.ts`).
- With `liveQuery` in a `$derived`, read the reactive values _outside_ the query function and pass them in. Otherwise `$derived` never sees the dependency (see `src/routes/cards/+page.svelte`).
- **Style:** system font stack only, mobile first, no accent colour, no hardcoded `font-weight` (use `--weight-medium`), no radius, no decorative borders, borderless text fields. Use the tokens in `src/app.css`.
- Code stays short and plain. Only add comments where something is non-obvious.
- No new dependencies without asking.

## Done when

- `pnpm check` (svelte-check plus the service worker `tsc`) has 0 errors and 0 warnings, and `pnpm test` passes.
- **New tests:**
  - Rebuild gives the same card no matter what order the same events arrive in.
  - Push and pull against a mocked `fetch`: retries don't create duplicates, and the cursor advances.
  - Server routes: duplicate events are ignored, paging works, a wrong token gets 401.

  Browser tests (real IndexedDB) go in `*.svelte.test.ts`.

- **Two browser profiles against one server:**
  - A card captured on A shows up on B.
  - Reviews done on both while offline merge once both are back online.
  - Images come across.
- The app still works fully offline. Sync just catches up later.
