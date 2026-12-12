import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheKey } from "../src/lib/cache";
import { parseQuery } from "../src/routes/metadata";
import { call, headers, json, limiter, makeEnv, stubFetch } from "./helpers";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const poster = (id: number, title: string, poster_path: string | null) => ({ id, title, name: title, poster_path });

describe("GET /v2/metadata — validation and gating", () => {
  it.each([
    "/v2/metadata?q=Heat",
    "/v2/metadata?type=podcast&q=Heat",
    "/v2/metadata?type=movie",
    "/v2/metadata?type=movie&q=%20%20",
    `/v2/metadata?type=movie&q=${"x".repeat(201)}`,
    "/v2/metadata?type=movie&q=Heat&year=95",
  ])("400 for %s", async (path) => {
    const fetchFn = stubFetch(() => json({}));
    const { res, body } = await call(path, makeEnv());
    expect(res.status).toBe(400);
    expect(body).toMatchObject({ status: "bad_request", cache_ttl: 0 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("426 update_required with update info when below min_version", async () => {
    const fetchFn = stubFetch(() => json({}));
    const { res, body } = await call("/v2/metadata?type=movie&q=Heat", makeEnv(), headers("2.5.0"));
    expect(res.status).toBe(426);
    expect(body).toMatchObject({ status: "update_required", cache_ttl: 0, update: { required: true, latest_version: "2.6.1" } });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("429 when the metadata limiter says no", async () => {
    stubFetch(() => json({}));
    const env = makeEnv({ METADATA_LIMITER: limiter(false) });
    const { res, body } = await call("/v2/metadata?type=movie&q=Heat", env);
    expect(res.status).toBe(429);
    expect(body).toMatchObject({ status: "rate_limited", retry_after: 60, cache_ttl: 60 });
    expect(env.METADATA_LIMITER!.limit).toHaveBeenCalledWith({ key: "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b" });
  });
});

describe("movie / tv (TMDB)", () => {
  it("uses the v4 bearer token and picks the first result with a poster", async () => {
    const fetchFn = stubFetch((url, init) => {
      expect(url.origin + url.pathname).toBe("https://api.themoviedb.org/3/search/movie");
      expect(url.searchParams.get("api_key")).toBeNull();
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
      return json({ results: [poster(1, "Unthinkable", null), poster(2, "Unthinkable", "/abc.jpg")] });
    });
    const { res, body } = await call("/v2/metadata?type=movie&q=Unthinkable&year=2010", makeEnv());
    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: "ok",
      type: "movie",
      match: {
        title: "Unthinkable",
        artist: null,
        album: null,
        image: "https://image.tmdb.org/t/p/w500/abc.jpg",
        url: "https://www.themoviedb.org/movie/2",
        source: "tmdb",
      },
      cache_ttl: 86400,
    });
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(new URL((fetchFn.mock.calls[0][0] as string)).searchParams.get("year")).toBe("2010");
  });

  it("retries without the year when the year search has no poster", async () => {
    const fetchFn = stubFetch((url) =>
      url.searchParams.get("year") ? json({ results: [] }) : json({ results: [poster(7, "Heat", "/h.jpg")] })
    );
    const { body } = await call("/v2/metadata?type=movie&q=Heat&year=1994", makeEnv());
    expect(body.match.url).toBe("https://www.themoviedb.org/movie/7");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("tv uses first_air_date_year and /tv/ urls", async () => {
    stubFetch((url) => {
      expect(url.pathname).toBe("/3/search/tv");
      expect(url.searchParams.get("first_air_date_year")).toBe("2008");
      return json({ results: [poster(1396, "Breaking Bad", "/bb.jpg")] });
    });
    const { body } = await call("/v2/metadata?type=tv&q=Breaking%20Bad&year=2008", makeEnv());
    expect(body.match).toMatchObject({ title: "Breaking Bad", url: "https://www.themoviedb.org/tv/1396" });
  });

  it("not_found with a 1 h ttl when nothing has a poster", async () => {
    stubFetch(() => json({ results: [poster(1, "X", null)] }));
    const { res, body } = await call("/v2/metadata?type=movie&q=Obscure", makeEnv());
    expect(res.status).toBe(200);
    expect(body).toEqual({ status: "not_found", type: "movie", cache_ttl: 3600 });
  });
});

describe("music (Deezer)", () => {
  const track = (title: string, album: string, cover: string | null) => ({
    title,
    link: `https://www.deezer.com/track/${title.length}`,
    artist: { name: "Disturbed" },
    album: { title: album, cover_xl: cover },
  });

  it("searches artist + title and prefers the requested album", async () => {
    stubFetch((url) => {
      expect(url.searchParams.get("q")).toBe("Disturbed The Sound of Silence");
      return json({
        data: [
          track("The Sound of Silence", "Live at Red Rocks", "https://cdn-images.dzcdn.net/live.jpg"),
          track("The Sound of Silence", "Immortalized", "http://cdn-images.dzcdn.net/imm.jpg"),
        ],
      });
    });
    const { body } = await call(
      "/v2/metadata?type=music&q=The%20Sound%20of%20Silence&artist=Disturbed&album=immortalized",
      makeEnv()
    );
    expect(body.match).toMatchObject({
      artist: "Disturbed",
      album: "Immortalized",
      image: "https://cdn-images.dzcdn.net/imm.jpg",
      source: "deezer",
    });
  });

  it("treats Deezer's 200 + error body as upstream_error (502, ttl 300)", async () => {
    stubFetch(() => json({ error: { code: 4, message: "Quota limit exceeded" } }));
    const { res, body } = await call("/v2/metadata?type=music&q=Song", makeEnv());
    expect(res.status).toBe(502);
    expect(body).toMatchObject({ status: "upstream_error", cache_ttl: 300 });
  });
});

describe("book (Google Books)", () => {
  it("returns the first volume with a thumbnail, upgraded to https", async () => {
    stubFetch(() =>
      json({
        items: [
          { volumeInfo: { title: "No Cover" } },
          {
            volumeInfo: {
              title: "Project Hail Mary",
              authors: ["Andy Weir"],
              imageLinks: { thumbnail: "http://books.google.com/content?id=1" },
              infoLink: "http://books.google.com/books?id=1",
            },
          },
        ],
      })
    );
    const { body } = await call("/v2/metadata?type=book&q=Project%20Hail%20Mary&artist=Andy%20Weir", makeEnv());
    expect(body.match).toEqual({
      title: "Project Hail Mary",
      artist: "Andy Weir",
      album: null,
      image: "https://books.google.com/content?id=1",
      url: "https://books.google.com/books?id=1",
      source: "google_books",
    });
  });
});

describe("upstream failures", () => {
  it("HTTP errors become 502 upstream_error with a generic message", async () => {
    stubFetch(() => json({ status_message: "Invalid API key: secret details" }, 401));
    const { res, body } = await call("/v2/metadata?type=movie&q=Heat", makeEnv());
    expect(res.status).toBe(502);
    expect(body).toEqual({
      status: "upstream_error",
      type: "movie",
      message: "A metadata provider is unavailable.",
      cache_ttl: 300,
    });
  });

  it("timeouts become 502 upstream_error", async () => {
    stubFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    const { res, body } = await call("/v2/metadata?type=book&q=Dune", makeEnv());
    expect(res.status).toBe(502);
    expect(body.status).toBe("upstream_error");
  });

  it("passes an abort signal to every upstream fetch", async () => {
    const fetchFn = stubFetch(() => json({ results: [] }));
    await call("/v2/metadata?type=movie&q=Heat", makeEnv());
    expect(fetchFn.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("parseQuery / cacheKey", () => {
  it("drops params that do not apply to the type", () => {
    const p = parseQuery(new URLSearchParams("type=movie&q=Heat&artist=x&album=y&year=1995"));
    expect(p).toEqual({ ok: true, query: { type: "movie", q: "Heat", year: "1995", artist: null, album: null } });
  });

  it("normalises case and whitespace in the cache key", () => {
    const a = parseQuery(new URLSearchParams("type=music&q=  The  Sound of Silence &artist=DISTURBED"));
    const b = parseQuery(new URLSearchParams("type=music&q=the sound of silence&artist=disturbed"));
    if (!a.ok || !b.ok) throw new Error("parse failed");
    expect(cacheKey(a.query)).toBe(cacheKey(b.query));
  });
});
