import { describe, expect, it } from "vitest";
import { compareVersions, parseVersion } from "../src/lib/version";

const cmp = (a: string, b: string) => Math.sign(compareVersions(parseVersion(a)!, parseVersion(b)!));

describe("parseVersion", () => {
  it("accepts exactly three numeric parts", () => {
    expect(parseVersion("2.6.0")).toEqual([2, 6, 0]);
    expect(parseVersion(" 2.6.0 ")).toEqual([2, 6, 0]);
  });
  it("rejects anything else", () => {
    for (const bad of ["2.6", "v2.6.0", "2.6.0-beta", "", "2.6.0.1", null, undefined]) {
      expect(parseVersion(bad as string)).toBeNull();
    }
  });
});

describe("compareVersions", () => {
  it("compares numerically, not as strings", () => {
    expect(cmp("2.10.0", "2.9.0")).toBe(1);
    expect(cmp("2.5.0", "2.5.0")).toBe(0);
    expect(cmp("2.4.0", "2.5.0")).toBe(-1);
    expect(cmp("3.0.0", "2.99.99")).toBe(1);
  });
});
