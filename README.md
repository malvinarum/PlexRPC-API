# PlexRPC API (v2)

Cloudflare Worker backend for [Plex Rich Presence](https://github.com/malvinarum/Plex-Rich-Presence) 2.6+.
Serves `https://<api-host>/v2/*`. The API contract is in [docs/API_v2.md](docs/API_v2.md).

Clients up to 2.5 use the archived v1 Worker (`/api/*`).

| Endpoint | Purpose |
|---|---|
| `GET /v2/health` | Uptime / route check, no headers needed |
| `GET /v2/config` | Discord client id, update info (from KV), announcement |
| `GET /v2/metadata` | Artwork + links: TMDB (movie/tv), Deezer (music), Google Books (book) |

## Development

```bash
npm install          # npm 11+ (npm 10 crashes on this dependency set)
npm test             # unit tests (Node, upstreams mocked)
npm run typecheck
npm run dev          # local Worker at http://localhost:8787/v2/health
```

Copy `wrangler.example.toml` to `wrangler.toml` first (git-ignored, so the real API host stays out of the
repository) and set the route's hostname in it.

`npm run dev` needs a `.dev.vars` file (git-ignored):

```
DISCORD_CLIENT_ID="..."
TMDB_READ_TOKEN="..."      # TMDB API Read Access Token (v4 bearer)
GOOGLE_BOOKS_API_KEY="..."
```

## Deployment

Secrets: `npx wrangler secret put DISCORD_CLIENT_ID` (same for `TMDB_READ_TOKEN`, `GOOGLE_BOOKS_API_KEY`).
Bindings are declared in `wrangler.toml` (copied from `wrangler.example.toml`; the `RELEASES` KV namespace
already exists). The Worker is attached by the route `<api-host>/v2/*` set there; after deploying, check that
both `/v2/health` (this Worker) and `/api/config/discord-id` (legacy Worker) still answer.
