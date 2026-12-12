// Single source of truth for version comparison (docs/API_v2.md §1.4).
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;

export type Version = [number, number, number];

export function parseVersion(input: string | null | undefined): Version | null {
  const m = VERSION_RE.exec((input ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}
