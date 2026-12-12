import { Hono } from "hono";

export interface Env {
  DISCORD_CLIENT_ID: string;
  TMDB_READ_TOKEN: string;
  GOOGLE_BOOKS_API_KEY: string;
}

const app = new Hono<{ Bindings: Env }>().basePath("/v2");

app.get("/health", (c) =>
  c.json({ status: "ok", service: "plexrpc-api", api: "v2", build: "dev" })
);

// TODO: header validation middleware, /config, /metadata (docs/API_v2.md §2)

app.notFound((c) => c.json({ status: "not_found_route", message: "Unknown endpoint." }, 404));

app.onError((err, c) => {
  console.error("[internal_error]", err);
  return c.json({ status: "internal_error", message: "Something went wrong.", cache_ttl: 60 }, 500);
});

export default app;
