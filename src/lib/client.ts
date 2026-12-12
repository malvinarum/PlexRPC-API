import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";
import { reply } from "./respond";
import { parseVersion } from "./version";

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Validates X-Client-UUID / X-App-Version (docs/API_v2.md §1.1) and exposes them as `c.var.client`. */
export const requireClient = createMiddleware<AppEnv>(async (c, next) => {
  const uuid = (c.req.header("X-Client-UUID") ?? "").trim().toLowerCase();
  const version = (c.req.header("X-App-Version") ?? "").trim();

  if (!UUID_V4_RE.test(uuid)) {
    return reply(c, "bad_request", { message: "Missing or invalid X-Client-UUID header.", cache_ttl: 0 });
  }
  if (!parseVersion(version)) {
    return reply(c, "bad_request", { message: "Missing or invalid X-App-Version header.", cache_ttl: 0 });
  }

  c.set("client", { uuid, version, uuidHash: await sha256Hex(uuid) });
  await next();
});
