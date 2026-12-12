import type { ApiStatus } from "./lib/respond";

export interface Env {
  // Secrets
  DISCORD_CLIENT_ID: string;
  TMDB_READ_TOKEN: string;
  GOOGLE_BOOKS_API_KEY: string;

  // Bindings (optional so local dev and tests run without them; all are configured in production)
  RELEASES?: KVNamespace;
  METADATA_LIMITER?: RateLimit;
  CONFIG_LIMITER?: RateLimit;
  ANALYTICS?: AnalyticsEngineDataset;
  CF_VERSION_METADATA?: WorkerVersionMetadata;
}

export interface Client {
  uuid: string;
  version: string;
  /** SHA-256 of the UUID, hex. The only form of the UUID that is stored or logged. */
  uuidHash: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    client: Client;
    apiStatus: ApiStatus;
  };
};
