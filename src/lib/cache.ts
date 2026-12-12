import type { MetadataQuery } from "../providers/types";

// Server-side TTLs (docs/API_v2.md §3), also sent to the client as cache_ttl.
export const TTL = { match: 86400, not_found: 3600, upstream_error: 300 } as const;

// Synthetic origin: the key only has to be a stable URL; it is never fetched.
const KEY_ORIGIN = "https://metadata-cache.plexrpc.internal";

const norm = (s: string | null) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function cacheKey(q: MetadataQuery): string {
  const params = new URLSearchParams({
    type: q.type,
    q: norm(q.q),
    year: q.year ?? "",
    artist: norm(q.artist),
    album: norm(q.album),
  });
  return `${KEY_ORIGIN}/v2/metadata?${params}`;
}

interface CachedEntry {
  body: Record<string, unknown>;
  /** Seconds left until the entry expires, so the client never caches longer than the edge. */
  remaining: number;
}

// The Cache API only exists on Workers; in Node tests it is absent and caching is skipped.
const edgeCache = (): Cache | null => (typeof caches !== "undefined" ? (caches as any).default ?? null : null);

export async function cacheGet(key: string): Promise<CachedEntry | null> {
  const cache = edgeCache();
  if (!cache) return null;
  const res = await cache.match(key);
  if (!res) return null;
  const expires = Number(res.headers.get("X-Expires-At"));
  const remaining = Math.floor((expires - Date.now()) / 1000);
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  return { body: await res.json(), remaining };
}

export function cachePut(key: string, body: Record<string, unknown>, ttl: number): Promise<void> | null {
  const cache = edgeCache();
  if (!cache || ttl <= 0) return null;
  // Stored as 200 regardless of the API status (the status lives in the body), so every entry is cacheable.
  const res = new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${ttl}`,
      "X-Expires-At": String(Date.now() + ttl * 1000),
    },
  });
  return cache.put(key, res);
}
