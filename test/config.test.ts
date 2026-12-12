import { afterEach, describe, expect, it, vi } from "vitest";
import { buildUpdateInfo, validateRelease } from "../src/lib/release";
import { call, headers, kv, limiter, makeEnv, RELEASE } from "./helpers";

afterEach(() => vi.restoreAllMocks());

describe("GET /v2/health", () => {
  it("answers without client headers", async () => {
    const { res, body } = await call("/v2/health", makeEnv(), {});
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: "ok", service: "plexrpc-api", api: "v2", build: "dev", commit: null,
      source: null, deploy_run: null, version_id: null });
  });

  it("links a CI deploy to its commit and workflow run", async () => {
    const sha = "282a3049f1c0b6d7e8a9b0c1d2e3f4a5b6c7d8e9";
    const env = makeEnv({
      GIT_COMMIT: sha, SOURCE_REPO: "https://github.com/malvinarum/PlexRPC-API", DEPLOY_RUN_ID: "49014470734",
      CF_VERSION_METADATA: { id: "9a0cb4e9-1111-2222-3333-444455556666", tag: "282a304", timestamp: "" },
    });
    const { body } = await call("/v2/health", env, {});
    expect(body).toMatchObject({
      build: "282a304",
      commit: sha,
      source: `https://github.com/malvinarum/PlexRPC-API/tree/${sha}`,
      deploy_run: "https://github.com/malvinarum/PlexRPC-API/actions/runs/49014470734",
      version_id: "9a0cb4e9",
    });
  });

  it("shows a manual deploy as one without a commit", async () => {
    const env = makeEnv({
      GIT_COMMIT: "not-a-sha", SOURCE_REPO: "https://evil.example/x/y", DEPLOY_RUN_ID: "12; drop",
      CF_VERSION_METADATA: { id: "9a0cb4e9-1111-2222-3333-444455556666", tag: "", timestamp: "" },
    });
    const { body } = await call("/v2/health", env, {});
    expect(body).toMatchObject({ build: "9a0cb4e9", commit: null, source: null, deploy_run: null, version_id: "9a0cb4e9" });
  });
});

describe("client headers", () => {
  it.each([
    ["missing uuid", { "X-App-Version": "2.6.0" }],
    ["non-v4 uuid", headers("2.6.0", "3f2b8c1e-9a4d-1e6f-8b2a-1c3d5e7f9a0b")],
    ["missing version", { "X-Client-UUID": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b" }],
    ["two-part version", headers("2.6")],
    ["prefixed version", headers("v2.6.0")],
  ])("rejects %s with 400 bad_request", async (_name, hdrs) => {
    for (const path of ["/v2/config", "/v2/metadata?type=movie&q=Heat"]) {
      const { res, body } = await call(path, makeEnv(), hdrs as Record<string, string>);
      expect(res.status).toBe(400);
      expect(body).toMatchObject({ status: "bad_request", cache_ttl: 0 });
    }
  });

  it("unknown routes answer 404 not_found_route", async () => {
    const { res, body } = await call("/v2/nope", makeEnv());
    expect(res.status).toBe(404);
    expect(body.status).toBe("not_found_route");
  });
});

describe("GET /v2/config", () => {
  it("returns discord id, ttl and an available update", async () => {
    const { res, body } = await call("/v2/config", makeEnv(), headers("2.6.0"));
    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: "ok",
      discord_client_id: "123456789012345678",
      config_ttl: 21600,
      update: {
        current_version: "2.6.0",
        latest_version: "2.6.1",
        min_version: "2.6.0",
        available: true,
        required: false,
        release: RELEASE,
      },
      announcement: null,
    });
  });

  it("still answers 200 when the client is below min_version", async () => {
    const { res, body } = await call("/v2/config", makeEnv(), headers("2.5.9"));
    expect(res.status).toBe(200);
    expect(body.update).toMatchObject({ available: true, required: true });
  });

  it("reports no update when the client is current", async () => {
    const { body } = await call("/v2/config", makeEnv(), headers("2.6.1"));
    expect(body.update).toMatchObject({ latest_version: "2.6.1", available: false, required: false, release: null });
  });

  it("works with no KV binding or empty KV", async () => {
    for (const RELEASES of [undefined, kv({})]) {
      const { res, body } = await call("/v2/config", makeEnv({ RELEASES }), headers("2.6.0"));
      expect(res.status).toBe(200);
      expect(body.update).toMatchObject({ min_version: null, available: false, required: false, release: null });
    }
  });

  it("ignores a release record with a foreign download URL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = { ...RELEASE, url: "https://evil.example/PlexRPC.exe" };
    const { body } = await call("/v2/config", makeEnv({ RELEASES: kv({ "release:latest": bad }) }));
    expect(body.update).toMatchObject({ available: false, release: null });
  });

  it("rate limits with 429 and Retry-After", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { res, body } = await call("/v2/config", makeEnv({ CONFIG_LIMITER: limiter(false) }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(body).toMatchObject({ status: "rate_limited", retry_after: 60, cache_ttl: 60 });
  });

  it("answers 500 internal_error with a generic message when the Discord id is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { res, body } = await call("/v2/config", makeEnv({ DISCORD_CLIENT_ID: "" }));
    expect(res.status).toBe(500);
    expect(body).toEqual({ status: "internal_error", message: "Something went wrong.", cache_ttl: 60 });
  });

  it("writes an analytics point with the hashed uuid, never the raw one", async () => {
    const env = makeEnv();
    await call("/v2/config", env);
    const write = env.ANALYTICS!.writeDataPoint as ReturnType<typeof vi.fn>;
    expect(write).toHaveBeenCalledOnce();
    const point = write.mock.calls[0][0];
    expect(point.blobs).toEqual(["/v2/config", "ok", "2.6.0", "XX"]);
    expect(point.indexes[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(point)).not.toContain("3f2b8c1e");
  });
});

describe("buildUpdateInfo / validateRelease", () => {
  it("compares numerically", () => {
    const r = { ...RELEASE, version: "2.10.0" };
    expect(buildUpdateInfo("2.9.0", r, "2.10.0")).toMatchObject({ available: true, required: true });
    expect(() => buildUpdateInfo("not-a-version", r, null)).toThrow(/invalid client version/);
  });
  it("rejects malformed release records", () => {
    expect(validateRelease({ ...RELEASE, sha256: "ABC" })).toBeNull();
    expect(validateRelease({ ...RELEASE, size: -1 })).toBeNull();
    expect(validateRelease({ ...RELEASE, version: "2.6" })).toBeNull();
    expect(validateRelease(RELEASE)).toEqual(RELEASE);
  });
});
