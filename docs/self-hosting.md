# Self-hosting sync

Skola works fully offline. A sync server only keeps your devices in step. It is one small Node app, the same SvelteKit build as the web app, with one user and one token.

## Run it

Use the prebuilt image from GitHub Container Registry. Save this as `compose.yaml`:

```yaml
services:
  skola:
    image: ghcr.io/h16nning/skola-server:latest
    restart: unless-stopped
    ports:
      - 127.0.0.1:3000:3000
    env_file: .env
    environment:
      BODY_SIZE_LIMIT: 20M
    volumes:
      - ./data:/data
```

Then:

```sh
echo "SKOLA_SYNC_TOKEN=$(openssl rand -hex 32)" > .env
docker compose up -d
```

To build the image yourself, run `docker build -t skola-server .` in this repo.

The server listens on `127.0.0.1:3000`. Put a reverse proxy with HTTPS in front (Caddy: `sync.example.com { reverse_proxy localhost:3000 }`), then enter the URL and the token in Settings → Sync. (under Own server; signing in with an email is for Skola accounts on sync.skola.cards).

The server already sends the CORS headers the web app needs, so you can enter your server in the web app at app.skola.cards as well as in the Mac app. It accepts any origin because the API is guarded by the token, not by cookies.

The web app is served over HTTPS, so browsers only let it reach your server over HTTPS too (plain `http://localhost` is the one exception). Put a reverse proxy with a certificate in front, as above.

## Settings (`.env`)

| Variable                         |                                                                          |
| -------------------------------- | ------------------------------------------------------------------------ |
| `SKOLA_SYNC_TOKEN`               | Bearer token the sync API expects. Required; sync is refused without it. |
| `SKOLA_DATA_DIR`                 | Folder for the database and images. `/data` in the container.            |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional. Lets the server check answers and cards.                       |

## Back up

Everything is in the data folder: `skola.sqlite` and `images/`. Copy it with SQLite's backup API (`sqlite3 skola.sqlite ".backup copy.sqlite"`) while the server runs.
