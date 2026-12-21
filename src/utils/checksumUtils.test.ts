import { describe, expect, it } from "vitest";
import {
  detectHashAlgorithmFromInput,
  evaluateChecksumComparison,
  isCachedChecksumValid,
  makeChecksumTaskKey,
  normalizeChecksumCacheKey,
} from "./checksumUtils";

const SAMPLE_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const SAMPLE_MD5 = "d41d8cd98f00b204e9800998ecf8427e";

describe("checksumUtils", () => {
  it("normalizes cache and task keys across Windows and POSIX paths", () => {
    expect(normalizeChecksumCacheKey("D:\\Foo\\Bar.iso")).toBe("d:/foo/bar.iso");
    expect(makeChecksumTaskKey("D:\\Foo\\Bar.iso", "sha256")).toBe(
      "d:/foo/bar.iso::sha256"
    );
  });

  it("validates cache freshness against size and modifiedMs", () => {
    const cached = {
      path: "d:/foo/bar.iso",
      size: 1024,
      modifiedMs: 1700000000000,
      sha256: { digest: SAMPLE_SHA256, elapsedMs: 12 },
    };
    expect(isCachedChecksumValid(cached, 1024, 1700000000000)).toBe(true);
    expect(isCachedChecksumValid(cached, 2048, 1700000000000)).toBe(false);
    expect(isCachedChecksumValid(cached, 1024, 1700000009999)).toBe(false);
    expect(isCachedChecksumValid(undefined, 1024, 1700000000000)).toBe(false);
  });

  it("detects SHA-256 and MD5 from hex input ignoring case and whitespace", () => {
    expect(detectHashAlgorithmFromInput(`  ${SAMPLE_SHA256.toUpperCase()}  `)).toEqual({
      normalized: SAMPLE_SHA256,
      algorithm: "sha256",
    });
    expect(detectHashAlgorithmFromInput(SAMPLE_MD5.toUpperCase())).toEqual({
      normalized: SAMPLE_MD5,
      algorithm: "md5",
    });
    expect(detectHashAlgorithmFromInput("not-a-hash").algorithm).toBeNull();
    expect(detectHashAlgorithmFromInput("deadbeef").algorithm).toBeNull();
  });

  it("evaluates comparison states accurately", () => {
    const cached = {
      sha256: { digest: SAMPLE_SHA256, elapsedMs: 5 },
    };
    expect(evaluateChecksumComparison("", cached)).toEqual({ kind: "empty" });
    expect(evaluateChecksumComparison("xyz", cached)).toEqual({ kind: "invalid" });
    expect(
      evaluateChecksumComparison(SAMPLE_SHA256.toUpperCase(), cached)
    ).toEqual({ kind: "match", algorithm: "sha256" });
    expect(
      evaluateChecksumComparison("0".repeat(64), cached)
    ).toEqual({ kind: "mismatch", algorithm: "sha256" });
    expect(evaluateChecksumComparison(SAMPLE_MD5, cached)).toEqual({
      kind: "missing",
      algorithm: "md5",
    });
  });
});
