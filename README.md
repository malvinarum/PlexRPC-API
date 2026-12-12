# PlexRPC API (v2)

[![CI](https://github.com/malvinarum/PlexRPC-API/actions/workflows/ci.yml/badge.svg)](https://github.com/malvinarum/PlexRPC-API/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://github.com/malvinarum/PlexRPC-API/blob/main/LICENSE)
[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa)](https://github.com/sponsors/malvinarum)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-support-yellow)](https://www.buymeacoffee.com/malvinarum)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/malvinarum/PlexRPC-API)

The official serverless backend for **[PlexRPC](https://github.com/malvinarum/Plex-Rich-Presence)** 2.6 and newer.

This Cloudflare Worker sits between the PlexRPC Windows client and the metadata services (TMDB, Deezer, Google Books).
It keeps every API key on the server, turns "what's playing" into artwork and links for your Discord status, and tells
the client when a new version is out, so the app can update itself.

> Clients up to 2.5 talk to the archived v1 Worker (`/api/*`), which keeps running unchanged.

## 🚀 Features

- **🎬 Movies & TV:** Posters and TMDB links, matched by title and year (with a fallback search when the year is off).
- **🎵 Music:** High-res album art and Deezer track links; the album name picks the right release when a track appears
  on several.
- **📖 Audiobooks:** Covers and book links from Google Books; the author helps find the right book.
- **⚡ Fast & cached:** Answers are cached at Cloudflare's edge (matches for a day, misses for an hour) and the client is
  told how long it may cache them too. Slow upstreams are cut off after 2.5 s instead of stalling your status.
- **🔄 Self-update feed:** `/v2/config` offers the latest release with its SHA256 and size, so the client can download,
  verify and install it with one click. A minimum version can be set to retire old clients.
- **🛡️ Fair use:** Per-client rate limits (30 metadata / 10 config requests per minute) protect the API quotas.
- **🔐 Keys stay secret:** TMDB, Google Books and the Discord application id live in Cloudflare's secret store, never in
  the client.
- **📊 Privacy-friendly stats:** Anonymous counts per endpoint, app version and country. The client id is hashed, and
  media titles or search queries are never stored.

## 🔍 Transparency

The official API runs exactly the code in this repository, and you can check that yourself:

1. Every push to `main` is tested and then deployed by the public [CI workflow](.github/workflows/ci.yml). Nobody
   uploads code by hand.
2. Open [`https://plexrpc-api.malvinarum.com/v2/health`](https://plexrpc-api.malvinarum.com/v2/health), the address PlexRPC talks to. It names the commit that is running and the
   workflow run that deployed it:

   ```json
   {
     "status": "ok", "service": "plexrpc-api", "api": "v2",
     "build": "282a304",
     "commit": "282a3049f1c0b6d7e8a9b0c1d2e3f4a5b6c7d8e9",
     "source": "https://github.com/malvinarum/PlexRPC-API/tree/282a3049f1c0b6d7e8a9b0c1d2e3f4a5b6c7d8e9",
     "deploy_run": "https://github.com/malvinarum/PlexRPC-API/actions/runs/49014470734",
     "version_id": "9a0cb4e9"
   }
   ```

3. Follow `source` to read that exact code, and `deploy_run` to see the tests pass and the deploy happen. The run's
   last step reads `/v2/health` back and fails if the live API isn't on that commit.

The only things not in the repository are the API keys. The production config is
generated from the public `wrangler.toml` by [`scripts/production-config.mjs`](scripts/production-config.mjs), which
changes nothing but the Worker name, the route (`plexrpc-api.malvinarum.com/v2/*`) and the KV namespace id. A deploy made any other way shows
`"commit": null`.

What this can't do: Cloudflare doesn't publish a signature of the code a Worker runs, so this is a public paper trail,
not cryptographic proof. Releases of the PlexRPC app itself carry GitHub build attestations, which are.

## 🛠️ Prerequisites

- **Node.js 22.19+** and **npm 11+** (npm 10 crashes on this dependency set)
- **Cloudflare account** (the free plan is enough)
- **API keys:**
  - [TMDB](https://developer.themoviedb.org/docs/getting-started): the *API Read Access Token* (v4)
  - [Google Books API](https://developers.google.com/books/docs/v1/using#APIKey) key
  - A [Discord application](https://discord.com/developers/applications) id for the Rich Presence

## 📥 Deployment

### One click

Press **Deploy to Cloudflare** above. Cloudflare forks the repository into your GitHub account, creates the `RELEASES`
KV namespace, asks for the three secrets (see [`.dev.vars.example`](.dev.vars.example)) and deploys the Worker
`plexrpc-api-selfhosted` to a `workers.dev` address.

### From the command line

1. **Install and log in:**

   ```bash
   npm install
   npx wrangler login
   ```

2. **Set the secrets:**

   ```bash
   npx wrangler secret put DISCORD_CLIENT_ID
   npx wrangler secret put TMDB_READ_TOKEN
   npx wrangler secret put GOOGLE_BOOKS_API_KEY
   ```

3. **Deploy:**

   ```bash
   npm run deploy
   ```

To serve it from your own domain, add a `routes` entry to [`wrangler.toml`](wrangler.toml).

### The official API

Deployed by the `deploy` job of the [CI workflow](.github/workflows/ci.yml) on every push to `main`, from the
`production` environment's secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `API_HOST` and
`RELEASES_KV_ID`. The job checks `/v2/health` afterwards.

For emergencies only, `npm run deploy:prod` deploys from a local `wrangler.production.toml` (generate it with
`API_HOST=… RELEASES_KV_ID=… node scripts/production-config.mjs`). Such a deploy shows `"commit": null` in
`/v2/health` until the next push to `main` deploys again.

## 📦 Publishing a release

The client's self-update reads two keys from the `RELEASES` KV namespace:

| Key | Value |
|---|---|
| `release:latest` | JSON: `version`, `url`, `sha256`, `size`, `notes_url`, `published_at` |
| `config:min_version` | Text, e.g. `2.6.0`. Clients below it are asked to update and get no more artwork |

A release is only offered if its `url` points to a
[PlexRPC GitHub release](https://github.com/malvinarum/Plex-Rich-Presence/releases) and its hash and size are
well-formed. New values reach clients within about a minute.

## 📡 API Endpoints

Base URL: `https://plexrpc-api.malvinarum.com/v2` (or your own deployment's address). The full contract is in [docs/API_v2.md](docs/API_v2.md).

| Endpoint | Purpose |
|---|---|
| `GET /v2/health` | Uptime and route check, no headers needed |
| `GET /v2/config` | Discord client id, update info, announcement |
| `GET /v2/metadata?type=…&q=…` | Artwork and links. `type` is `movie`, `tv`, `music` or `book`; optional `year`, `artist`, `album` |

**Headers** (all endpoints except `/health`):

- `X-Client-UUID`: a random UUIDv4, created once per install.
- `X-App-Version`: the client version, e.g. `2.6.0`.

They're used for rate limiting and anonymous version stats, not for authentication.

## 🧑‍💻 Development

```bash
npm test             # unit tests (upstreams mocked)
npm run typecheck
npm run dev          # local Worker at http://localhost:8787/v2/health
```

`npm run dev` needs a `.dev.vars` file with the three secrets (git-ignored; copy
[`.dev.vars.example`](.dev.vars.example)).

## 📜 License

This project is licensed under the [GPL-3.0 license](LICENSE). Feel free to fork, modify, and distribute it, as long as
derivative works are also released as open source under GPL-3.0.

## ⚠️ Disclaimer

**PlexRPC** is a community-developed, open-source project. It is **not** affiliated, associated, authorized, endorsed
by, or in any way officially connected with **Plex, Inc.**, **Discord Inc.**, or any of their subsidiaries or affiliates.

- The official Plex website can be found at <https://www.plex.tv>.
- The official Discord website can be found at <https://discord.com>.
