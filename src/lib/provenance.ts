import type { Env } from "../env";

/**
 * Where the running code came from, for /v2/health (docs/API_v2.md §2.1).
 * The deploy workflow passes GIT_COMMIT, SOURCE_REPO and DEPLOY_RUN_ID as vars; anything malformed is ignored,
 * so a manual deploy shows commit/source/deploy_run as null.
 */
export interface Provenance {
  build: string;
  commit: string | null;
  source: string | null;
  deploy_run: string | null;
  version_id: string | null;
}

const COMMIT_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const RUN_ID_RE = /^[0-9]{1,20}$/;

export function provenance(env: Env | undefined): Provenance {
  const meta = env?.CF_VERSION_METADATA;
  const versionId = meta?.id ? meta.id.slice(0, 8) : null;
  const commit = env?.GIT_COMMIT && COMMIT_RE.test(env.GIT_COMMIT) ? env.GIT_COMMIT : null;
  const repo = env?.SOURCE_REPO && REPO_RE.test(env.SOURCE_REPO) ? env.SOURCE_REPO : null;
  const runId = env?.DEPLOY_RUN_ID && RUN_ID_RE.test(env.DEPLOY_RUN_ID) ? env.DEPLOY_RUN_ID : null;
  return {
    build: commit ? commit.slice(0, 7) : meta?.tag || versionId || "dev",
    commit,
    source: commit && repo ? `${repo}/tree/${commit}` : null,
    deploy_run: repo && runId ? `${repo}/actions/runs/${runId}` : null,
    version_id: versionId,
  };
}
