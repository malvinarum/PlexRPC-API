import { fetchJson, type Match, type MetadataQuery } from "./types";

const API = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

async function search(kind: "movie" | "tv", query: string, year: string | null, token: string): Promise<any[]> {
  const params = new URLSearchParams({ query, include_adult: "false" });
  if (year) params.set(kind === "movie" ? "year" : "first_air_date_year", year);
  const data = await fetchJson("tmdb", `${API}/search/${kind}?${params}`, { Authorization: `Bearer ${token}` });
  return Array.isArray(data?.results) ? data.results : [];
}

/** First result that has a poster (docs/API_v2.md §2.3). Year narrows the search, with a fallback without it. */
export async function lookupTmdb(q: MetadataQuery, token: string): Promise<Match | null> {
  const kind = q.type === "tv" ? "tv" : "movie";
  let results = await search(kind, q.q, q.year, token);
  let hit = results.find((r) => typeof r?.poster_path === "string" && r.poster_path);

  // Plex and TMDB years can disagree (festival vs. theatrical release), so retry without the year.
  if (!hit && q.year) {
    results = await search(kind, q.q, null, token);
    hit = results.find((r) => typeof r?.poster_path === "string" && r.poster_path);
  }
  if (!hit) return null;

  return {
    title: kind === "movie" ? hit.title ?? q.q : hit.name ?? q.q,
    artist: null,
    album: null,
    image: `${IMAGE_BASE}${hit.poster_path}`,
    url: `https://www.themoviedb.org/${kind}/${hit.id}`,
    source: "tmdb",
  };
}
