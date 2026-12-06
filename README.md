# Skola

Flashcards that treat the card as the thing to get right. Skola helps while you write, while you recall and when you fail. See [principles](docs/principles.md).

- **Local first.** Everything works offline. Data lives in IndexedDB as an event log; cards are folded from it.
- **Sync is optional.** One small Node server keeps devices in step. See [self-hosting](docs/self-hosting.md) and [sync](docs/sync.md).
- **Web and Mac.** One SvelteKit app, also shipped as a Tauri desktop app.
- **Seven languages.** English, German, Spanish, French, Norwegian, Portuguese and Swedish, through Paraglide.

## Develop

Requires Node and pnpm. The Mac app also needs Rust.

```sh
pnpm install
pnpm dev
```

| Command                  | Does                             |
| ------------------------ | -------------------------------- |
| `pnpm check`             | Type-check                       |
| `pnpm lint`              | Prettier and ESLint              |
| `pnpm test`              | Unit tests                       |
| `pnpm build`             | Node server build                |
| `pnpm build:static`      | Static build                     |
| `pnpm tauri dev`         | Mac app against the dev server   |
| `scripts/install-mac.sh` | Build the Mac app and install it |
| `scripts/release.sh`     | Release the Mac app from a tag   |

Turn on Developer mode under Settings → General to get the Developer pane. It links to a seed tool that fills a throwaway database with synthetic cards. The tool exists only under `pnpm dev`.

## Layout

| Path           | Holds                                    |
| -------------- | ---------------------------------------- |
| `src/lib/core` | Events, scheduling and exams, free of UI |
| `src/lib/db`   | Dexie schema, the write path and queries |
| `src/routes`   | Pages and the sync API                   |
| `messages`     | Translations                             |
| `src-tauri`    | The Mac app                              |
| `docs`         | Principles, sync design, self-hosting    |
