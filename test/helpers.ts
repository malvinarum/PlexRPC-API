import { vi } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";

export const UUID = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b";

export const RELEASE = {
  version: "2.6.1",
  url: "https://github.com/malvinarum/Plex-Rich-Presence/releases/download/v2.6.1/PlexRPC.exe",
  sha256: "3d49c6a334d979b4547d0606981713b5a63d3fbe62ec95838f2a0347270a29d7",
  size: 23797486,
  notes_url: "https://github.com/malvinarum/Plex-Rich-Presence/releases/tag/v2.6.1",
  published_at: "2026-12-20T18:00:00Z",
};

export function kv(data: Record<string, unknown>): KVNamespace {
  return {
    get: vi.fn(async (key: string, opts?: { type?: string }) => {
      if (!(key in data)) return null;
      const v = data[key];
      return opts?.type === "json" ? v : typeof v === "string" ? v : JSON.stringify(v);
    }),
  } as unknown as KVNamespace;
}

export function limiter(success = true): RateLimit {
  return { limit: vi.fn(async () => ({ success })) };
}

export function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DISCORD_CLIENT_ID: "123456789012345678",
    TMDB_READ_TOKEN: "test-token",
    GOOGLE_BOOKS_API_KEY: "test-key",
    RELEASES: kv({ "release:latest": RELEASE, "config:min_version": "2.6.0" }),
    METADATA_LIMITER: limiter(),
    CONFIG_LIMITER: limiter(),
    ANALYTICS: { writeDataPoint: vi.fn() },
    ...overrides,
  };
}

export function headers(version = "2.6.0", uuid = UUID): Record<string, string> {
  return { "X-Client-UUID": uuid, "X-App-Version": version };
}

export async function call(path: string, env: Env, hdrs: Record<string, string> = headers()) {
  const res = await app.request(path, { headers: hdrs }, env);
  return { res, body: (await res.json()) as any };
}

/** Stubs global fetch with a router over upstream URLs. */
export function stubFetch(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url), init)
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
