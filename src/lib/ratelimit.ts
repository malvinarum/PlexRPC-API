import type { Context } from "hono";
import type { AppEnv } from "../env";
import { reply } from "./respond";

// Rate Limiting bindings only support 10 s or 60 s periods; both limiters use 60 s (wrangler.toml).
const RETRY_AFTER = 60;

/** Returns a 429 response when the client is over the limit, otherwise null. No binding → no limit (local dev). */
export async function rateLimit(c: Context<AppEnv>, limiter: RateLimit | undefined): Promise<Response | null> {
  if (!limiter) return null;
  const { success } = await limiter.limit({ key: c.var.client.uuid });
  if (success) return null;
  console.warn(`[rate_limited] ${c.req.path} v${c.var.client.version} client=${c.var.client.uuidHash.slice(0, 12)}`);
  return reply(
    c,
    "rate_limited",
    { message: "Too many requests.", retry_after: RETRY_AFTER, cache_ttl: RETRY_AFTER },
    { "Retry-After": String(RETRY_AFTER) }
  );
}
