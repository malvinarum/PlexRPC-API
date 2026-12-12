import { Hono } from "hono";
import type { AppEnv } from "./env";
import { analytics } from "./lib/analytics";
import { requireClient } from "./lib/client";
import { reply } from "./lib/respond";
import { configRoute } from "./routes/config";
import { metadataRoute } from "./routes/metadata";

export type { Env } from "./env";

const app = new Hono<AppEnv>().basePath("/v2");

app.use("*", analytics);

app.get("/health", (c) =>
  reply(c, "ok", {
    service: "plexrpc-api",
    api: "v2",
    build: c.env.CF_VERSION_METADATA?.tag || c.env.CF_VERSION_METADATA?.id?.slice(0, 8) || "dev",
  })
);

app.use("/config", requireClient);
app.use("/metadata", requireClient);
app.route("/config", configRoute);
app.route("/metadata", metadataRoute);

app.notFound((c) => reply(c, "not_found_route", { message: "Unknown endpoint." }));

app.onError((err, c) => {
  const client = c.get("client");
  console.error(
    `[internal_error] ${c.req.path} v${client?.version ?? "?"} client=${client?.uuidHash.slice(0, 12) ?? "?"}`,
    err
  );
  return reply(c, "internal_error", { message: "Something went wrong.", cache_ttl: 60 });
});

export default app;
