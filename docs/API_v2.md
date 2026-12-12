# PlexRPC API v2 — Contract

Status: **Draft** (for PlexRPC client 2.6.0+)
Base URL: `https://plexrpc-api.malvinarum.com/v2`

The v1 API (`/api/*`) stays on the legacy Worker for clients ≤ 2.5 and is frozen.
`/v2/*` is served by a separate Worker attached via the route
`plexrpc-api.malvinarum.com/v2/*` (routes take precedence over the legacy Custom Domain).

---

## 1. Conventions

### 1.1 Request headers (all endpoints except `/health`)

| Header | Required | Format | Notes |
|---|---|---|---|
| `X-Client-UUID` | yes | UUIDv4 | Generated once per install, stored in config |
| `X-App-Version` | yes | `MAJOR.MINOR.PATCH` (e.g. `2.6.0`) | Exactly three numeric parts |
| `User-Agent` | recommended | `PlexRPC/<version> (Windows)` | |

Missing or malformed `X-Client-UUID` / `X-App-Version` → `400 bad_request`.
These headers are used for rate limiting and anonymous version analytics. They are **not** authentication.

### 1.2 Responses

- Always JSON (`application/json; charset=utf-8`).
- Every body has a `status` string. Clients branch on `status`, not on message text.
- Clients **must ignore unknown fields**. New optional fields may be added within v2; anything breaking goes to `/v3`.

| HTTP | `status` | Meaning |
|---|---|---|
| 200 | `ok` | Success |
| 200 | `not_found` | Lookup worked, nothing matched (normal outcome, not an error) |
| 400 | `bad_request` | Missing/invalid parameters or headers |
| 404 | `not_found_route` | Unknown endpoint |
| 426 | `update_required` | Client is below `min_version` |
| 429 | `rate_limited` | Too many requests; see `retry_after` |
| 502 | `upstream_error` | Deezer / TMDB / Google Books failed or timed out |
| 500 | `internal_error` | Bug on our side; generic message only, details go to logs |

Error body shape:

```json
{ "status": "rate_limited", "message": "Too many requests.", "retry_after": 30, "cache_ttl": 30 }
```

`message` is human-readable and may change; never parse it.

### 1.3 Client-side caching (`cache_ttl`)

Metadata responses include `cache_ttl` (seconds). The client caches the response for exactly that long,
keyed by its request parameters.

- `cache_ttl: 0` → do not cache.
- Missing `cache_ttl` → cache for at most 60 s.
- The client must never cache a response indefinitely.

### 1.4 Version comparison

Versions are compared numerically, part by part (`2.10.0 > 2.9.0`). The server performs the comparison and
returns booleans (`update.available`, `update.required`); the client displays them and does not re-derive them.
Comparison logic lives in one function in the Worker and is unit-tested.

---

## 2. Endpoints

### 2.1 `GET /v2/health`

No headers required. For uptime checks, route verification and checking which code is running.

```json
{
  "status": "ok",
  "service": "plexrpc-api",
  "api": "v2",
  "build": "a1b2c3d",
  "commit": "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  "source": "https://github.com/malvinarum/PlexRPC-API/tree/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  "deploy_run": "https://github.com/malvinarum/PlexRPC-API/actions/runs/12345678901",
  "version_id": "9a0cb4e9"
}
```

- `commit`, `source`, `deploy_run` come from the deploy workflow (`GIT_COMMIT`, `SOURCE_REPO`, `DEPLOY_RUN_ID` vars).
  They are `null` for any deploy made outside it (local `wrangler deploy`, `wrangler dev`, the Deploy button).
- `build` is the short commit, or else the Cloudflare version tag or id, or `dev`.
- `version_id` is the Cloudflare Worker version (first 8 characters), as shown in the Cloudflare dashboard.

### 2.2 `GET /v2/config`

Called at startup and then every `config_ttl` seconds (and on demand from the tray, e.g. "Check for updates").

**200**

```json
{
  "status": "ok",
  "discord_client_id": "123456789012345678",
  "config_ttl": 21600,
  "update": {
    "current_version": "2.6.0",
    "latest_version": "2.6.1",
    "min_version": "2.6.0",
    "available": true,
    "required": false,
    "release": {
      "version": "2.6.1",
      "url": "https://github.com/malvinarum/Plex-Rich-Presence/releases/download/v2.6.1/PlexRPC.exe",
      "sha256": "3d49c6a334d979b4547d0606981713b5a63d3fbe62ec95838f2a0347270a29d7",
      "size": 23797486,
      "notes_url": "https://github.com/malvinarum/Plex-Rich-Presence/releases/tag/v2.6.1",
      "published_at": "2026-12-20T18:00:00Z"
    }
  },
  "announcement": null
}
```

- `update.release` is `null` when `available` is `false`.
- `update.min_version` is `null` while no minimum is set; `latest_version` then equals `current_version` if no newer
  release exists.
- The server only offers a release whose `url` passes rule 1 below and whose `sha256`/`size` are well-formed;
  a bad KV record is ignored (logged), never sent.
- `update.required: true` means the client is below `min_version`. `/v2/config` still answers `200`
  (so the client can show the update UI); `/v2/metadata` answers `426`.
- `announcement` (optional, usually `null`): `{ "id": "2026-12-outage", "level": "info"|"warning", "text": "...", "url": "..." }`.
  The client shows each `id` at most once (tray notification).

**Client rules for self-update**

1. Only accept `release.url` starting with
   `https://github.com/malvinarum/Plex-Rich-Presence/releases/download/`. Anything else → ignore the update.
2. After download, the file's SHA256 must equal `release.sha256` (lowercase hex) and its size must equal
   `release.size`. Otherwise delete it and report the failure.
3. Never install without an explicit user click.

### 2.3 `GET /v2/metadata`

Query parameters:

| Param | Required | Applies to | Notes |
|---|---|---|---|
| `type` | yes | — | `movie` \| `tv` \| `music` \| `book` |
| `q` | yes | all | Title (movie/tv/book) or track title (music). 1–200 chars |
| `year` | no | movie, tv | 4 digits; used to disambiguate, with fallback to a search without year |
| `artist` | no | music, book | |
| `album` | no | music | Preferred album when several tracks match |

**200 — match**

```json
{
  "status": "ok",
  "type": "movie",
  "match": {
    "title": "Unthinkable",
    "artist": null,
    "album": null,
    "image": "https://image.tmdb.org/t/p/w500/abc.jpg",
    "url": "https://www.themoviedb.org/movie/12345",
    "source": "tmdb"
  },
  "cache_ttl": 86400
}
```

`source`: `tmdb` | `deezer` | `google_books`. `image` is always `https://`.
For movie/tv the first result **with a poster** is used, not merely the first result.

**200 — no match**

```json
{ "status": "not_found", "type": "movie", "cache_ttl": 3600 }
```

**Errors** use the shapes in §1.2, with these `cache_ttl` values:

| Status | `cache_ttl` |
|---|---|
| `bad_request` | 0 |
| `update_required` | 0 (body also contains the `update` object from §2.2) |
| `rate_limited` | equal to `retry_after` |
| `upstream_error` | 300 |
| `internal_error` | 60 |

---

## 3. Server behaviour (non-normative for clients)

- **Rate limiting:** Cloudflare Rate Limiting binding, keyed by `X-Client-UUID`, ~30 requests / 60 s for
  `/v2/metadata`. `/v2/config` has a separate limit of 10 / 60 s (normal use is one call per 6 h).
  Exceeding returns `429` with `Retry-After: 60`. Order on `/v2/metadata`: parameter check → `min_version`
  (`426`) → rate limit → cache → upstream.
- **Caching:** Cloudflare Cache API, key = `type` + normalised `q` (trimmed, lowercased, collapsed spaces) +
  optional params. TTLs: match 24 h, not found 1 h, upstream error 5 min. A cache hit returns the
  *remaining* lifetime as `cache_ttl`, so client and edge expire together.
- **Timeouts:** every upstream request is aborted after 2.5 s → `502 upstream_error`.
- **Release data:** stored in Workers KV, not environment variables:
  - `release:latest` → the `release` object from §2.2
  - `config:min_version` → e.g. `"2.6.0"`
  Written by the client repo's GitHub Actions release workflow via the Cloudflare API; no Worker redeploy needed.
- **Secrets:** `DISCORD_CLIENT_ID`, `TMDB_READ_TOKEN` (v4 bearer), `GOOGLE_BOOKS_API_KEY`.
- **Analytics (Workers Analytics Engine):** per request: endpoint, `status`, client version, country,
  SHA-256 of the client UUID. Media titles and queries are **not** stored.
- **Logging:** `update_required`, `rate_limited` and `internal_error` responses are logged with client version
  and hashed UUID.

---

## 4. Migration from v1

| v1 | v2 |
|---|---|
| `GET /api/config/discord-id` | `GET /v2/config` |
| `GET /api/metadata/{type}?q=` | `GET /v2/metadata?type={type}&q=` |
| Fake "Update Required" metadata with `found: true` | `426 update_required` + update info in `/v2/config` |
| `found: true/false` | `status: ok / not_found` |
| Client decides cache lifetime | Server sends `cache_ttl` |
| `LATEST_CLIENT_VERSION` env var | KV `release:latest` + `config:min_version` |

Legacy retirement: once analytics show few v1 clients, move the hostname's Custom Domain to the v2 Worker
and answer `/api/*` with a final update notice (then `410 Gone`).
