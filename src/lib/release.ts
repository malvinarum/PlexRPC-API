import type { Env } from "../env";
import { compareVersions, parseVersion } from "./version";

// docs/API_v2.md §2.2 and §3 (KV keys).
export const KV_RELEASE_LATEST = "release:latest";
export const KV_MIN_VERSION = "config:min_version";
export const RELEASE_URL_PREFIX = "https://github.com/malvinarum/Plex-Rich-Presence/releases/download/";
const KV_CACHE_TTL = 60; // seconds; KV edge cache, so a new release shows up within ~1 min

export interface Release {
  version: string;
  url: string;
  sha256: string;
  size: number;
  notes_url: string;
  published_at: string;
}

export interface UpdateInfo {
  current_version: string;
  latest_version: string;
  min_version: string | null;
  available: boolean;
  required: boolean;
  release: Release | null;
}

/** Rejects anything the client would refuse anyway, so a bad KV write can never offer a broken update. */
export function validateRelease(raw: unknown): Release | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ok =
    typeof r.version === "string" && parseVersion(r.version) !== null &&
    typeof r.url === "string" && r.url.startsWith(RELEASE_URL_PREFIX) &&
    typeof r.sha256 === "string" && /^[0-9a-f]{64}$/.test(r.sha256) &&
    typeof r.size === "number" && Number.isInteger(r.size) && r.size > 0 &&
    typeof r.notes_url === "string" && r.notes_url.startsWith("https://github.com/malvinarum/Plex-Rich-Presence/") &&
    typeof r.published_at === "string";
  if (!ok) return null;
  return {
    version: r.version as string,
    url: r.url as string,
    sha256: r.sha256 as string,
    size: r.size as number,
    notes_url: r.notes_url as string,
    published_at: r.published_at as string,
  };
}

export async function readReleaseData(env: Env): Promise<{ release: Release | null; minVersion: string | null }> {
  if (!env.RELEASES) return { release: null, minVersion: null };
  const [rawRelease, rawMin] = await Promise.all([
    env.RELEASES.get(KV_RELEASE_LATEST, { type: "json", cacheTtl: KV_CACHE_TTL }),
    env.RELEASES.get(KV_MIN_VERSION, { type: "text", cacheTtl: KV_CACHE_TTL }),
  ]);
  const release = validateRelease(rawRelease);
  if (rawRelease !== null && !release) console.error("[release] invalid release:latest in KV, ignoring it");
  const minVersion = rawMin && parseVersion(rawMin) ? rawMin.trim() : null;
  if (rawMin !== null && !minVersion) console.error("[release] invalid config:min_version in KV, ignoring it");
  return { release, minVersion };
}

/** The single place where update availability is decided (docs/API_v2.md §1.4). */
export function buildUpdateInfo(clientVersion: string, release: Release | null, minVersion: string | null): UpdateInfo {
  // The client middleware only lets valid versions through; fail loudly if that ever changes.
  const client = parseVersion(clientVersion);
  if (!client) throw new Error(`buildUpdateInfo: invalid client version "${clientVersion}"`);
  const latest = release ? parseVersion(release.version) : null; // validateRelease checked it; null = no offer
  const min = minVersion ? parseVersion(minVersion) : null;

  const available = latest !== null && compareVersions(latest, client) > 0;
  const required = min !== null && compareVersions(client, min) < 0;

  return {
    current_version: clientVersion,
    latest_version: release && available ? release.version : clientVersion,
    min_version: minVersion,
    available,
    required,
    release: available ? release : null,
  };
}
