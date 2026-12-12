export type MediaType = "movie" | "tv" | "music" | "book";

export interface MetadataQuery {
  type: MediaType;
  q: string;
  year: string | null;
  artist: string | null;
  album: string | null;
}

export interface Match {
  title: string;
  artist: string | null;
  album: string | null;
  image: string;
  url: string | null;
  source: "tmdb" | "deezer" | "google_books";
}

/** Thrown for any upstream failure (HTTP error, timeout, bad body). Maps to 502 upstream_error. */
export class UpstreamError extends Error {
  constructor(public readonly provider: string, detail: string) {
    super(`${provider}: ${detail}`);
    this.name = "UpstreamError";
  }
}

export const UPSTREAM_TIMEOUT_MS = 2500;
export const USER_AGENT = "PlexRPC-API/2 (+https://github.com/malvinarum/PlexRPC-API-v2)";

export async function fetchJson(provider: string, url: string, headers: Record<string, string> = {}): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    const name = (err as Error)?.name;
    throw new UpstreamError(provider, name === "TimeoutError" || name === "AbortError" ? "timeout" : "network error");
  }
  if (!res.ok) throw new UpstreamError(provider, `HTTP ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new UpstreamError(provider, "invalid JSON");
  }
}

/** Only https images reach Discord; plain http ones are upgraded, anything else is dropped. */
export function httpsImage(url: unknown): string | null {
  if (typeof url !== "string" || !url) return null;
  if (url.startsWith("https://")) return url;
  if (url.startsWith("http://")) return "https://" + url.slice("http://".length);
  return null;
}
