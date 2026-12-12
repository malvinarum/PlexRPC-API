import { fetchJson, httpsImage, UpstreamError, type Match, type MetadataQuery } from "./types";

export async function lookupDeezer(q: MetadataQuery): Promise<Match | null> {
  const search = [q.artist, q.q].filter(Boolean).join(" ");
  const params = new URLSearchParams({ q: search, limit: "25" });
  const data = await fetchJson("deezer", `https://api.deezer.com/search?${params}`);

  // Deezer reports quota and other errors as HTTP 200 with an { error: {...} } body.
  if (data?.error) throw new UpstreamError("deezer", `error code ${data.error.code ?? "?"}`);

  const tracks: any[] = Array.isArray(data?.data) ? data.data : [];
  const withCover = tracks.filter((t) => httpsImage(t?.album?.cover_xl ?? t?.album?.cover_big));
  if (withCover.length === 0) return null;

  let best = withCover[0];
  if (q.album) {
    const target = q.album.toLowerCase();
    best = withCover.find((t) => typeof t.album?.title === "string" && t.album.title.toLowerCase().includes(target)) ?? best;
  }

  return {
    title: best.title ?? q.q,
    artist: best.artist?.name ?? null,
    album: best.album?.title ?? null,
    image: httpsImage(best.album.cover_xl ?? best.album.cover_big)!,
    url: typeof best.link === "string" ? best.link : null,
    source: "deezer",
  };
}
