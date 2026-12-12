# PlexRPC API (v2)

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://github.com/malvinarum/PlexRPC-API/blob/main/LICENSE)
[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa)](https://github.com/sponsors/malvinarum)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-support-yellow)](https://www.buymeacoffee.com/malvinarum)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/malvinarum/PlexRPC-API)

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

`npm run dev` needs a `.dev.vars` file (git-ignored; copy `.dev.vars.example`):

```
DISCORD_CLIENT_ID="..."
TMDB_READ_TOKEN="..."      # TMDB API Read Access Token (v4 bearer)
GOOGLE_BOOKS_API_KEY="..."
```

## Deployment

**Your own copy:** use the *Deploy to Cloudflare* button above. It forks the repository into your account, creates the
`RELEASES` KV namespace, asks for the three secrets (see `.dev.vars.example`) and deploys the Worker
`plexrpc-api-selfhosted` to a `workers.dev` address. To serve it from your own domain, add a `routes` entry to
`wrangler.toml`. From the command line the same is `npm run deploy` after setting the secrets with
`npx wrangler secret put DISCORD_CLIENT_ID` (same for `TMDB_READ_TOKEN`, `GOOGLE_BOOKS_API_KEY`).

**The official API:** `npm run deploy:prod` deploys the Worker `plexrpc-api-v2` with `wrangler.production.toml`, a
git-ignored copy of `wrangler.toml` that adds the production route `<api-host>/v2/*` and the existing KV namespace
id. After deploying, check that both `/v2/health` (this Worker) and `/api/config/discord-id` (legacy Worker) still
answer.

## License

This project is licensed under the [GPL-3.0 license](LICENSE). Feel free to fork, modify, and distribute it, as long as
derivative works are also released as open source under GPL-3.0.

## Disclaimer

**PlexRPC** is a community-developed, open-source project. It is **not** affiliated, associated, authorized, endorsed
by, or in any way officially connected with **Plex, Inc.**, **Discord Inc.**, or any of their subsidiaries or affiliates.

- The official Plex website can be found at <https://www.plex.tv>.
- The official Discord website can be found at <https://discord.com>.
