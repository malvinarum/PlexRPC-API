import { Hono } from "hono";
import type { AppEnv } from "../env";
import { cacheGet, cacheKey, cachePut, TTL } from "../lib/cache";
import { rateLimit } from "../lib/ratelimit";
import { buildUpdateInfo, readReleaseData } from "../lib/release";
import { reply } from "../lib/respond";
import { lookupGoogleBooks } from "../providers/books";
import { lookupDeezer } from "../providers/deezer";
import { lookupTmdb } from "../providers/tmdb";
import { UpstreamError, type Match, type MediaType, type MetadataQuery } from "../providers/types";

const TYPES: readonly MediaType[] = ["movie", "tv", "music", "book"];
const MAX_LEN = 200;

type Parsed = { ok: true; query: MetadataQuery } | { ok: false; message: string };

export function parseQuery(params: URLSearchParams): Parsed {
  const type = params.get("type") as MediaType | null;
  if (!type || !TYPES.includes(type)) return { ok: false, message: "type must be one of movie, tv, music, book." };

  const q = (params.get("q") ?? "").trim();
  if (q.length < 1 || q.length > MAX_LEN) return { ok: false, message: `q must be 1-${MAX_LEN} characters.` };

  const optional = (name: string) => {
    const v = (params.get(name) ?? "").trim();
    return v ? v : null;
  };
  const year = optional("year");
  const artist = optional("artist");
  const album = optional("album");

  if (year !== null && !/^\d{4}$/.test(year)) return { ok: false, message: "year must be 4 digits." };
  if ((artist?.length ?? 0) > MAX_LEN || (album?.length ?? 0) > MAX_LEN) {
    return { ok: false, message: `artist and album must be at most ${MAX_LEN} characters.` };
  }

  // Ignore parameters that do not apply to the type, so they don't split the cache.
  return {
    ok: true,
    query: {
      type,
      q,
      year: type === "movie" || type === "tv" ? year : null,
      artist: type === "music" || type === "book" ? artist : null,
      album: type === "music" ? album : null,
    },
  };
}

export const metadataRoute = new Hono<AppEnv>();

metadataRoute.get("/", async (c) => {
  const parsed = parseQuery(new URL(c.req.url).searchParams);
  if (!parsed.ok) return reply(c, "bad_request", { message: parsed.message, cache_ttl: 0 });
  const query = parsed.query;
  const client = c.var.client;

  const { release, minVersion } = await readReleaseData(c.env);
  const update = buildUpdateInfo(client.version, release, minVersion);
  if (update.required) {
    console.warn(`[update_required] metadata v${client.version} client=${client.uuidHash.slice(0, 12)}`);
    return reply(c, "update_required", { message: "This version of PlexRPC is no longer supported.", update, cache_ttl: 0 });
  }

  const limited = await rateLimit(c, c.env.METADATA_LIMITER);
  if (limited) return limited;

  const key = cacheKey(query);
  const cached = await cacheGet(key);
  if (cached) {
    const { status, ...rest } = cached.body as { status: "ok" | "not_found" | "upstream_error" };
    return reply(c, status, { ...rest, cache_ttl: cached.remaining }, { "X-Cache": "HIT" });
  }

  let body: Record<string, unknown>;
  let ttl: number;
  try {
    const match = await lookup(query, c.env);
    if (match) {
      body = { status: "ok", type: query.type, match };
      ttl = TTL.match;
    } else {
      body = { status: "not_found", type: query.type };
      ttl = TTL.not_found;
    }
  } catch (err) {
    if (!(err instanceof UpstreamError)) throw err;
    console.warn(`[upstream_error] ${err.message}`);
    body = { status: "upstream_error", type: query.type, message: "A metadata provider is unavailable." };
    ttl = TTL.upstream_error;
  }

  const put = cachePut(key, body, ttl);
  if (put) {
    try {
      c.executionCtx.waitUntil(put);
    } catch {
      await put; // no ExecutionContext (tests)
    }
  }

  const { status, ...rest } = body as { status: "ok" | "not_found" | "upstream_error" };
  return reply(c, status, { ...rest, cache_ttl: ttl }, { "X-Cache": "MISS" });
});

function lookup(query: MetadataQuery, env: AppEnv["Bindings"]): Promise<Match | null> {
  switch (query.type) {
    case "movie":
    case "tv":
      if (!env.TMDB_READ_TOKEN) throw new Error("TMDB_READ_TOKEN is not set");
      return lookupTmdb(query, env.TMDB_READ_TOKEN);
    case "music":
      return lookupDeezer(query);
    case "book":
      // The key is optional: without it Google Books still answers, but with a much smaller shared quota.
      return lookupGoogleBooks(query, env.GOOGLE_BOOKS_API_KEY);
  }
}
