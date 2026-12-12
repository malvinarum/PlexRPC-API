# PlexRPC API (v2)

Cloudflare Worker backend for [Plex Rich Presence](https://github.com/malvinarum/Plex-Rich-Presence) 2.6+.
Serves `https://api.example.com/v2/*`. The API contract is in [docs/API_v2.md](docs/API_v2.md).

Clients up to 2.5 use the archived v1 Worker (`/api/*`).

```bash
npm install
npm test        # unit tests
npm run dev     # local Worker at http://localhost:8787/v2/health
```
