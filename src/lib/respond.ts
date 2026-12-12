import type { Context } from "hono";
import type { AppEnv } from "../env";

// docs/API_v2.md §1.2
export type ApiStatus =
  | "ok"
  | "not_found"
  | "bad_request"
  | "not_found_route"
  | "update_required"
  | "rate_limited"
  | "upstream_error"
  | "internal_error";

const HTTP: Record<ApiStatus, 200 | 400 | 404 | 426 | 429 | 500 | 502> = {
  ok: 200,
  not_found: 200,
  bad_request: 400,
  not_found_route: 404,
  update_required: 426,
  rate_limited: 429,
  upstream_error: 502,
  internal_error: 500,
};

export function httpStatusFor(status: ApiStatus) {
  return HTTP[status];
}

/** Every response goes through here so `status` is always set and analytics can see it. */
export function reply(
  c: Context<AppEnv>,
  status: ApiStatus,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {}
) {
  c.set("apiStatus", status);
  for (const [k, v] of Object.entries(headers)) c.header(k, v);
  return c.json({ status, ...body }, HTTP[status]);
}
