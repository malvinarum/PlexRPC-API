import { fetchJson, httpsImage, type Match, type MetadataQuery } from "./types";

export async function lookupGoogleBooks(q: MetadataQuery, apiKey: string): Promise<Match | null> {
  const search = [q.q, q.artist].filter(Boolean).join(" ");
  const params = new URLSearchParams({ q: search, maxResults: "5", printType: "books" });
  if (apiKey) params.set("key", apiKey);
  const data = await fetchJson("google_books", `https://www.googleapis.com/books/v1/volumes?${params}`);

  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  const hit = items
    .map((i) => i?.volumeInfo)
    .find((v) => httpsImage(v?.imageLinks?.thumbnail));
  if (!hit) return null;

  return {
    title: hit.title ?? q.q,
    artist: Array.isArray(hit.authors) && hit.authors.length ? String(hit.authors[0]) : null,
    album: null,
    image: httpsImage(hit.imageLinks.thumbnail)!,
    url: httpsImage(hit.infoLink),
    source: "google_books",
  };
}
