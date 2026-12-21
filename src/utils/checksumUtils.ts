import type { CachedFileChecksum, ChecksumAlgorithm } from "../types";

export function normalizeChecksumCacheKey(path: string): string {
  return path.replace(/\\/g, "/").trim().toLowerCase();
}

export function makeChecksumTaskKey(
  path: string,
  algorithm: ChecksumAlgorithm
): string {
  return `${normalizeChecksumCacheKey(path)}::${algorithm}`;
}

export function isCachedChecksumValid(
  cached: CachedFileChecksum | undefined,
  size?: number,
  modifiedMs?: number
): boolean {
  if (!cached) return false;
  if (typeof size === "number" && cached.size !== size) {
    return false;
  }
  if (
    typeof modifiedMs === "number" &&
    modifiedMs > 0 &&
    cached.modifiedMs > 0 &&
    cached.modifiedMs !== modifiedMs
  ) {
    return false;
  }
  return true;
}

export type ChecksumVerifyStatus =
  | { kind: "empty" }
  | { kind: "invalid" }
  | { kind: "match"; algorithm: ChecksumAlgorithm }
  | { kind: "mismatch"; algorithm: ChecksumAlgorithm }
  | { kind: "missing"; algorithm: ChecksumAlgorithm };

const HEX_RE = /^[0-9a-f]+$/;

export function detectHashAlgorithmFromInput(rawInput: string): {
  normalized: string;
  algorithm: ChecksumAlgorithm | null;
} {
  const normalized = rawInput.trim().toLowerCase();
  if (!normalized || !HEX_RE.test(normalized)) {
    return { normalized, algorithm: null };
  }
  if (normalized.length === 64) {
    return { normalized, algorithm: "sha256" };
  }
  if (normalized.length === 32) {
    return { normalized, algorithm: "md5" };
  }
  return { normalized, algorithm: null };
}

export function evaluateChecksumComparison(
  rawInput: string,
  cached?: Pick<CachedFileChecksum, "sha256" | "md5">
): ChecksumVerifyStatus {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: "empty" };
  }
  const { normalized, algorithm } = detectHashAlgorithmFromInput(trimmed);
  if (!algorithm) {
    return { kind: "invalid" };
  }
  const computed = cached?.[algorithm]?.digest;
  if (!computed) {
    return { kind: "missing", algorithm };
  }
  if (computed.toLowerCase() === normalized) {
    return { kind: "match", algorithm };
  }
  return { kind: "mismatch", algorithm };
}
