// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueueDrawer } from "./QueueDrawer";
import { useAppStore } from "../store/useAppStore";
import type { TransferJobSnapshot } from "../types";

vi.mock("../api", () => ({
  apiControlTransferJob: vi.fn().mockResolvedValue([]),
}));

function makeJob(overrides: Partial<TransferJobSnapshot>): TransferJobSnapshot {
  return {
    id: "job-1",
    jobType: "copy",
    sources: ["D:/src/demo.txt"],
    sourceItems: [
      {
        path: "D:/src/demo.txt",
        name: "demo.txt",
        isDir: false,
      },
    ],
    destination: "D:/dest",
    conflictStrategy: "rename",
    status: "completed",
    totalBytes: 1024,
    processedBytes: 1024,
    totalFiles: 1,
    processedFiles: 1,
    skippedFiles: 0,
    overwrittenFiles: 0,
    renamedFiles: 0,
    currentFile: "Completed",
    speedBytesPerSec: 0,
    createdAtMs: 1_700_000_000_000,
    completedAtMs: 1_700_000_001_000,
    errorMessage: null,
    ...overrides,
  };
}

describe("QueueDrawer detailed path & action logging integration", () => {
  beforeEach(() => {
    useAppStore.getState().resetToFactoryDefaults();
    useAppStore.getState().setLanguage("zh-TW");
    useAppStore.getState().setShowQueueDrawer(true);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("displays clear action, kind, filename, and full source path for trash/delete jobs", () => {
    useAppStore.getState().setTransferJobs([
      makeJob({
        id: "trash-1",
        jobType: "trash",
        sources: ["D:/work/report.pdf"],
        sourceItems: [
          { path: "D:/work/report.pdf", name: "report.pdf", isDir: false },
        ],
        destination: null,
      }),
    ]);

    render(<QueueDrawer />);

    expect(screen.getByText("移至回收筒")).toBeInTheDocument();
    expect(screen.getByText("檔案")).toBeInTheDocument();
    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("D:/work/report.pdf")).toBeInTheDocument();
  });

  it("displays folder kind, source path, and destination path for move jobs", () => {
    useAppStore.getState().setTransferJobs([
      makeJob({
        id: "move-dir-1",
        jobType: "move",
        sources: ["D:/src/assets"],
        sourceItems: [
          { path: "D:/src/assets", name: "assets", isDir: true },
        ],
        destination: "D:/archive",
      }),
    ]);

    render(<QueueDrawer />);

    expect(screen.getByText("搬移")).toBeInTheDocument();
    expect(screen.getByText("目錄")).toBeInTheDocument();
    expect(screen.getByText("assets")).toBeInTheDocument();
    expect(screen.getByText("D:/src/assets")).toBeInTheDocument();
    expect(screen.getByText("D:/archive")).toBeInTheDocument();
  });

  it("summarizes multi-item jobs and expands full per-item paths on toggle", () => {
    useAppStore.getState().setTransferJobs([
      makeJob({
        id: "multi-1",
        jobType: "copy",
        sources: ["D:/batch/a.txt", "D:/batch/sub_folder"],
        sourceItems: [
          { path: "D:/batch/a.txt", name: "a.txt", isDir: false },
          { path: "D:/batch/sub_folder", name: "sub_folder", isDir: true },
        ],
        destination: "D:/backup",
        totalFiles: 2,
        processedFiles: 2,
      }),
    ]);

    const { container } = render(<QueueDrawer />);

    expect(screen.getByText("a.txt 等 2 項")).toBeInTheDocument();
    expect(screen.getByText("D:/batch")).toBeInTheDocument();
    expect(screen.getByText("D:/backup")).toBeInTheDocument();
    expect(
      container.querySelector('[data-queue-items-list="multi-1"]')
    ).toBeNull();

    const toggleBtn = container.querySelector(
      'button[data-queue-toggle-items="multi-1"]'
    ) as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    fireEvent.click(toggleBtn);

    const list = container.querySelector('[data-queue-items-list="multi-1"]');
    expect(list).not.toBeNull();
    expect(screen.getByText("D:/batch/a.txt")).toBeInTheDocument();
    expect(screen.getByText("D:/batch/sub_folder")).toBeInTheDocument();
  });

  it("falls back cleanly to raw sources when sourceItems is absent", () => {
    useAppStore.getState().setTransferJobs([
      makeJob({
        id: "legacy-1",
        jobType: "delete",
        sources: ["C:\\temp\\old.log"],
        sourceItems: undefined,
        destination: null,
      }),
    ]);

    render(<QueueDrawer />);

    expect(screen.getByText("永久刪除")).toBeInTheDocument();
    expect(screen.getByText("old.log")).toBeInTheDocument();
    expect(screen.getByText("C:/temp/old.log")).toBeInTheDocument();
  });
});
