// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { FileChecksumResult } from "../types";

const mockComputeChecksum = vi.fn();
const mockCancelChecksum = vi.fn().mockResolvedValue(true);

vi.mock("../api", async () => {
  const actual = await vi.importActual<typeof import("../api")>("../api");
  return {
    ...actual,
    apiComputeChecksum: (...args: unknown[]) => mockComputeChecksum(...args),
    apiCancelChecksum: (...args: unknown[]) => mockCancelChecksum(...args),
    isTauriRuntime: () => false,
  };
});

import { ChecksumSection } from "./ChecksumSection";
import { useAppStore } from "../store/useAppStore";

const SHA256_A = "a".repeat(64);
const MD5_A = "b".repeat(32);

describe("ChecksumSection", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    useAppStore.setState({
      language: "en",
      checksumCache: {},
      activeChecksumTasks: {},
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("computes SHA-256 and MD5 independently, caches across file switches, and supports copy + target verification", async () => {
    mockComputeChecksum.mockImplementation(
      async (path: string, algorithm: "sha256" | "md5"): Promise<FileChecksumResult> => ({
        path,
        size: 2048,
        modifiedMs: 1700000000000,
        algorithm,
        digest: algorithm === "sha256" ? SHA256_A : MD5_A,
        cancelled: false,
        elapsedMs: 12,
      })
    );

    const onNotify = vi.fn();
    const { rerender } = render(
      <ChecksumSection
        filePath="D:/tmp/a.iso"
        fileSize={2048}
        modifiedMs={1700000000000}
        onNotify={onNotify}
      />
    );

    // Always-visible verify input is present even before computing
    const verifyInput = screen.getByPlaceholderText(
      /Paste target SHA-256 or MD5/i
    );
    expect(verifyInput).toBeTruthy();

    // Compute SHA-256 only
    fireEvent.click(screen.getByRole("button", { name: /^SHA-256$/i }));
    await waitFor(() => {
      expect(screen.getByText(SHA256_A)).toBeTruthy();
    });
    expect(mockComputeChecksum).toHaveBeenCalledTimes(1);
    expect(mockComputeChecksum).toHaveBeenCalledWith(
      "D:/tmp/a.iso",
      "sha256",
      expect.any(String),
      undefined
    );

    // Copy SHA-256
    fireEvent.click(screen.getByRole("button", { name: /Copy/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(SHA256_A);

    // Switch to another file (simulating tab switch), then switch back
    rerender(
      <ChecksumSection
        filePath="D:/tmp/b.iso"
        fileSize={4096}
        modifiedMs={1700000000001}
        onNotify={onNotify}
      />
    );
    expect(screen.queryByText(SHA256_A)).toBeNull();

    rerender(
      <ChecksumSection
        filePath="D:/tmp/a.iso"
        fileSize={2048}
        modifiedMs={1700000000000}
        onNotify={onNotify}
      />
    );
    // Cached SHA-256 is still visible without recomputing
    expect(screen.getByText(SHA256_A)).toBeTruthy();
    expect(mockComputeChecksum).toHaveBeenCalledTimes(1);

    // Paste matching SHA-256 (uppercase with whitespace)
    fireEvent.change(verifyInput, {
      target: { value: `  ${SHA256_A.toUpperCase()}  ` },
    });
    expect(screen.getByText(/Matches SHA-256/i)).toBeTruthy();

    // Paste MD5 before computing MD5 -> offers one-click compute
    fireEvent.change(verifyInput, { target: { value: MD5_A } });
    expect(screen.getByText(/MD5 not computed yet/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Compute MD5/i }));
    await waitFor(() => {
      expect(screen.getByText(MD5_A)).toBeTruthy();
      expect(screen.getByText(/Matches MD5/i)).toBeTruthy();
    });
  });

  it("shows live progress and allows cancelling an in-flight checksum computation", async () => {
    const deferred: { resolve?: (res: FileChecksumResult) => void } = {};
    mockComputeChecksum.mockImplementation(
      () =>
        new Promise<FileChecksumResult>((resolve) => {
          deferred.resolve = resolve;
        })
    );

    render(
      <ChecksumSection
        filePath="D:/tmp/large.iso"
        fileSize={10 * 1024 * 1024}
        modifiedMs={1700000000000}
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^SHA-256$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cancel/i })).toBeTruthy();
    });

    const activeTasks = useAppStore.getState().activeChecksumTasks;
    const activeTask = Object.values(activeTasks)[0];
    expect(activeTask).toBeTruthy();

    useAppStore.getState().updateChecksumProgress({
      taskId: activeTask.taskId,
      path: "D:/tmp/large.iso",
      algorithm: "sha256",
      processedBytes: 5 * 1024 * 1024,
      totalBytes: 10 * 1024 * 1024,
      percent: 50,
    });

    await waitFor(() => {
      expect(screen.getByText(/50% · 5 MB \/ 10 MB/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));
    await waitFor(() => {
      expect(mockCancelChecksum).toHaveBeenCalledWith(activeTask.taskId);
      expect(screen.queryByRole("button", { name: /Cancel/i })).toBeNull();
    });

    deferred.resolve?.({
      path: "D:/tmp/large.iso",
      size: 10 * 1024 * 1024,
      modifiedMs: 1700000000000,
      algorithm: "sha256",
      digest: null,
      cancelled: true,
      elapsedMs: 50,
    });
  });
});
