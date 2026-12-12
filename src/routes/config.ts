import { Hono } from "hono";
import type { AppEnv } from "../env";
import { rateLimit } from "../lib/ratelimit";
import { buildUpdateInfo, readReleaseData } from "../lib/release";
import { reply } from "../lib/respond";

export const CONFIG_TTL = 6 * 60 * 60; // 6 h

export const configRoute = new Hono<AppEnv>();

configRoute.get("/", async (c) => {
  const limited = await rateLimit(c, c.env.CONFIG_LIMITER);
  if (limited) return limited;

  const discordId = c.env.DISCORD_CLIENT_ID;
  if (!discordId) throw new Error("DISCORD_CLIENT_ID is not set");

  const { release, minVersion } = await readReleaseData(c.env);
  const update = buildUpdateInfo(c.var.client.version, release, minVersion);
  if (update.required) {
    console.warn(`[update_required] config v${c.var.client.version} client=${c.var.client.uuidHash.slice(0, 12)}`);
  }

  return reply(c, "ok", {
    discord_client_id: discordId,
    config_ttl: CONFIG_TTL,
    update,
    announcement: null,
  });
});
