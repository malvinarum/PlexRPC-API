import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";

/**
 * One Analytics Engine data point per request (docs/API_v2.md §3).
 * blobs: endpoint, status, client version, country · doubles: 1 · index: hashed client UUID.
 * Media titles and queries are never written.
 */
export const analytics = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  const dataset = c.env?.ANALYTICS;
  if (!dataset || c.req.path === "/v2/health") return;
  try {
    const client = c.get("client");
    const country = (c.req.raw as { cf?: { country?: string } }).cf?.country ?? "XX";
    dataset.writeDataPoint({
      indexes: [client?.uuidHash.slice(0, 32) ?? "anonymous"],
      blobs: [c.req.path, c.get("apiStatus") ?? "unknown", client?.version ?? "unknown", country],
      doubles: [1],
    });
  } catch (err) {
    console.error("[analytics] writeDataPoint failed", err);
  }
});
