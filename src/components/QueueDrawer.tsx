import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Pause,
  Play,
  XCircle,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Minimize2,
  Maximize2,
  X,
  GripHorizontal,
  Folder,
  File as FileIcon,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { apiControlTransferJob } from "../api";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import { formatBytes } from "../utils/formatters";
import type { TransferJobSnapshot, TransferSourceItem } from "../types";

function normalizeDisplayPath(raw: string): string {
  return raw.replace(/\\/g, "/");
}

function extractBaseName(raw: string): string {
  const normalized = normalizeDisplayPath(raw).replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function extractParentDir(raw: string): string {
  const normalized = normalizeDisplayPath(raw).replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  if (idx < 0) return "";
  if (idx === 0) return "/";
  return normalized.slice(0, idx);
}

function resolveSourceItems(job: TransferJobSnapshot): TransferSourceItem[] {
  if (job.sourceItems && job.sourceItems.length > 0) {
    return job.sourceItems;
  }
  return job.sources.map((src) => ({
    path: normalizeDisplayPath(src),
    name: extractBaseName(src),
    isDir: false,
  }));
}

function summarizeSourcePath(items: TransferSourceItem[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0].path;
  const parents = new Set(items.map((item) => extractParentDir(item.path)));
  if (parents.size === 1) {
    const commonParent = Array.from(parents)[0];
    if (commonParent) return commonParent;
  }
  return items[0].path;
}

function formatJobTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return "";
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export const QueueDrawer: React.FC = () => {
  const { t, format } = useTranslation();
  const showQueueDrawer = useAppStore((s) => s.showQueueDrawer);
  const setShowQueueDrawer = useAppStore((s) => s.setShowQueueDrawer);
  const transferJobs = useAppStore((s) => s.transferJobs);
  const setTransferJobs = useAppStore((s) => s.setTransferJobs);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [expandedJobs, setExpandedJobs] = useState<Record<string, boolean>>({});
  const [autoHideCountdown, setAutoHideCountdown] = useState<number | null>(
    null
  );

  const dragStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const widgetRef = useRef<HTMLDivElement>(null);
  const hadActiveJobsRef = useRef(false);

  const activeJobs = transferJobs.filter(
    (j) =>
      j.status === "running" ||
      j.status === "scanning" ||
      j.status === "queued" ||
      j.status === "paused"
  );
  const failedJobs = transferJobs.filter((j) => j.status === "failed");
  const isWorking = activeJobs.length > 0;

  useEffect(() => {
    if (isWorking) {
      hadActiveJobsRef.current = true;
      setAutoHideCountdown(null);
      setMinimized(false);
    }
  }, [isWorking]);

  useEffect(() => {
    if (
      showQueueDrawer &&
      hadActiveJobsRef.current &&
      !isWorking &&
      transferJobs.length > 0 &&
      failedJobs.length === 0
    ) {
      setAutoHideCountdown(3);
      const interval = setInterval(() => {
        setAutoHideCountdown((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            clearInterval(interval);
            hadActiveJobsRef.current = false;
            setShowQueueDrawer(false);
            return null;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [
    showQueueDrawer,
    isWorking,
    transferJobs.length,
    failedJobs.length,
    setShowQueueDrawer,
  ]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current) return;
      const dx = e.clientX - dragStartRef.current.mouseX;
      const dy = e.clientY - dragStartRef.current.mouseY;
      const nextX = Math.max(
        12,
        Math.min(window.innerWidth - 320, dragStartRef.current.startX + dx)
      );
      const nextY = Math.max(
        48,
        Math.min(window.innerHeight - 80, dragStartRef.current.startY + dy)
      );
      setPos({ x: nextX, y: nextY });
    };

    const handleMouseUp = () => {
      dragStartRef.current = null;
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  if (!showQueueDrawer) return null;

  const handleControl = async (
    jobId: string,
    action: "pause" | "resume" | "cancel" | "remove" | "clear_completed"
  ) => {
    setAutoHideCountdown(null);
    hadActiveJobsRef.current = false;
    try {
      const next = await apiControlTransferJob(jobId, action);
      setTransferJobs(next);
      triggerRefresh();
    } catch (err) {
      console.error("Queue control error:", err);
    }
  };

  const renderStrategyBadge = (job: TransferJobSnapshot) => {
    if (job.jobType !== "copy" && job.jobType !== "move") return null;
    switch (job.conflictStrategy) {
      case "skip":
        return (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] shrink-0">
            {t.queue.strategySkip}
          </span>
        );
      case "overwrite":
        return (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-rose-300 text-[10px] shrink-0">
            {t.queue.strategyOverwrite}
          </span>
        );
      case "rename":
        return (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 text-[10px] shrink-0">
            {t.queue.strategyRename}
          </span>
        );
    }
  };

  const renderJobTypeBadge = (job: TransferJobSnapshot) => {
    switch (job.jobType) {
      case "copy":
        return (
          <span className="px-1.5 py-0.5 rounded bg-accent-500/20 text-accent-300 font-medium text-[10px]">
            {t.queue.typeCopy}
          </span>
        );
      case "move":
        return (
          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-medium text-[10px]">
            {t.queue.typeMove}
          </span>
        );
      case "trash":
        return (
          <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 font-medium text-[10px]">
            {t.queue.typeTrash}
          </span>
        );
      case "delete":
        return (
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-medium text-[10px]">
            {t.queue.typeDelete}
          </span>
        );
    }
  };

  const startDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = widgetRef.current?.getBoundingClientRect();
    const currentX = pos ? pos.x : rect ? rect.left : window.innerWidth - 420;
    const currentY = pos ? pos.y : rect ? rect.top : window.innerHeight - 320;
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: currentX,
      startY: currentY,
    };
  };

  const floatingStyle: React.CSSProperties = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px` }
    : { right: "16px", bottom: "16px" };

  if (minimized) {
    return (
      <div
        ref={widgetRef}
        style={floatingStyle}
        onMouseDown={startDrag}
        className="fixed z-40 flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-slate-900/95 backdrop-blur-md border border-slate-700 shadow-2xl text-xs cursor-move select-none"
      >
        {isWorking ? (
          <Loader2 size={14} className="text-accent-400 animate-spin shrink-0" />
        ) : failedJobs.length > 0 ? (
          <AlertCircle size={14} className="text-rose-400 shrink-0" />
        ) : (
          <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
        )}
        <span className="text-slate-200 font-medium">
          {isWorking
            ? format(t.queue.pillWorking, { count: activeJobs.length })
            : format(t.queue.pillDone, { count: transferJobs.length })}
        </span>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="p-1 rounded-full hover:bg-slate-800 text-slate-300 hover:text-white"
          title={t.queue.expandTooltip}
        >
          <Maximize2 size={12} />
        </button>
        <button
          type="button"
          onClick={() => {
            setAutoHideCountdown(null);
            hadActiveJobsRef.current = false;
            setShowQueueDrawer(false);
          }}
          className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-rose-400"
          title={t.queue.hideTooltip}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={widgetRef}
      style={floatingStyle}
      onMouseEnter={() => {
        if (autoHideCountdown !== null) {
          setAutoHideCountdown(null);
          hadActiveJobsRef.current = false;
        }
      }}
      className="fixed z-40 w-[440px] max-w-[92vw] max-h-[420px] rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden select-none"
    >
      <div
        onMouseDown={startDrag}
        className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 bg-slate-950/80 text-xs cursor-move"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal size={14} className="text-slate-500 shrink-0" />
          <Activity size={14} className="text-accent-400 shrink-0" />
          <span className="font-semibold text-white truncate">
            {format(t.queue.title, { count: transferJobs.length })}
          </span>
          {autoHideCountdown !== null && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
              {format(t.queue.autoHideCountdown, { sec: autoHideCountdown })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {transferJobs.length > 0 && (
            <button
              type="button"
              onClick={() => handleControl("", "clear_completed")}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[11px]"
              title={t.queue.clearCompletedTooltip}
            >
              <Trash2 size={12} />
              <span>{t.queue.clearBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
            title={t.queue.minimizeTooltip}
          >
            <Minimize2 size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoHideCountdown(null);
              hadActiveJobsRef.current = false;
              setShowQueueDrawer(false);
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400"
            title={t.queue.closeTooltip}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
        {transferJobs.length === 0 ? (
          <div className="py-8 text-center text-slate-500">
            {t.queue.emptyQueue}
          </div>
        ) : (
          transferJobs.map((job) => {
            const pct =
              job.totalBytes > 0
                ? Math.min(
                    100,
                    Math.round((job.processedBytes / job.totalBytes) * 100)
                  )
                : job.totalFiles > 0
                ? Math.min(
                    100,
                    Math.round((job.processedFiles / job.totalFiles) * 100)
                  )
                : 0;

            const sourceItems = resolveSourceItems(job);
            const firstItem = sourceItems[0];
            const sourcePathSummary = summarizeSourcePath(sourceItems);
            const isExpanded = Boolean(expandedJobs[job.id]);
            const timeLabel = formatJobTime(job.createdAtMs);
            const destPath = job.destination
              ? normalizeDisplayPath(job.destination)
              : null;

            return (
              <div
                key={job.id}
                data-queue-job-id={job.id}
                className="p-2.5 rounded-lg bg-slate-950/85 border border-slate-800/90 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    {renderJobTypeBadge(job)}
                    {renderStrategyBadge(job)}
                    {timeLabel && (
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {job.speedBytesPerSec > 0 && job.status === "running" && (
                      <span className="text-emerald-400 font-mono text-[10px]">
                        {formatBytes(job.speedBytesPerSec)}/s
                      </span>
                    )}
                    {job.status === "running" && (
                      <button
                        type="button"
                        onClick={() => handleControl(job.id, "pause")}
                        className="p-1 rounded bg-slate-800 hover:bg-amber-500/20 text-amber-300"
                        title={t.queue.pauseTooltip}
                      >
                        <Pause size={11} />
                      </button>
                    )}
                    {job.status === "paused" && (
                      <button
                        type="button"
                        onClick={() => handleControl(job.id, "resume")}
                        className="p-1 rounded bg-slate-800 hover:bg-emerald-500/20 text-emerald-300"
                        title={t.queue.resumeTooltip}
                      >
                        <Play size={11} />
                      </button>
                    )}
                    {(job.status === "running" ||
                      job.status === "paused" ||
                      job.status === "queued" ||
                      job.status === "scanning") && (
                      <button
                        type="button"
                        onClick={() => handleControl(job.id, "cancel")}
                        className="p-1 rounded bg-slate-800 hover:bg-rose-500/20 text-rose-400"
                        title={t.queue.cancelTooltip}
                      >
                        <XCircle size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {firstItem && (
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {firstItem.isDir ? (
                        <Folder
                          size={12}
                          className="text-amber-400 shrink-0"
                        />
                      ) : (
                        <FileIcon
                          size={12}
                          className="text-slate-400 shrink-0"
                        />
                      )}
                      {sourceItems.length === 1 && (
                        <span className="px-1 py-0.2 rounded bg-slate-800/90 text-slate-400 text-[9px] shrink-0">
                          {firstItem.isDir
                            ? t.queue.kindFolder
                            : t.queue.kindFile}
                        </span>
                      )}
                      <span
                        className="text-slate-100 font-medium truncate text-[11px] select-text"
                        title={firstItem.name}
                      >
                        {sourceItems.length === 1
                          ? firstItem.name
                          : format(t.queue.itemAndMore, {
                              name: firstItem.name,
                              count: sourceItems.length,
                              more: sourceItems.length - 1,
                            })}
                      </span>
                    </div>

                    {sourceItems.length > 1 && (
                      <button
                        type="button"
                        data-queue-toggle-items={job.id}
                        onClick={() =>
                          setExpandedJobs((prev) => ({
                            ...prev,
                            [job.id]: !prev[job.id],
                          }))
                        }
                        className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-[10px] shrink-0"
                      >
                        <span>
                          {isExpanded
                            ? t.queue.collapseItems
                            : format(t.queue.expandItems, {
                                count: sourceItems.length,
                              })}
                        </span>
                        {isExpanded ? (
                          <ChevronUp size={11} />
                        ) : (
                          <ChevronDown size={11} />
                        )}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-0.5 text-[10px] font-mono bg-slate-900/70 rounded px-2 py-1 border border-slate-800/70">
                  {sourcePathSummary && (
                    <div
                      className="flex items-center gap-1.5 min-w-0 text-slate-300"
                      title={sourcePathSummary}
                    >
                      <span className="text-slate-500 font-sans shrink-0">
                        {t.queue.sourceLabel}:
                      </span>
                      <span className="truncate select-text">
                        {sourcePathSummary}
                      </span>
                    </div>
                  )}
                  {destPath && (
                    <div
                      className="flex items-center gap-1.5 min-w-0 text-accent-300"
                      title={destPath}
                    >
                      <span className="text-slate-500 font-sans shrink-0 inline-flex items-center gap-0.5">
                        <ArrowRight size={10} />
                        {t.queue.destinationLabel}:
                      </span>
                      <span className="truncate select-text">{destPath}</span>
                    </div>
                  )}
                </div>

                {isExpanded && sourceItems.length > 1 && (
                  <div
                    data-queue-items-list={job.id}
                    className="max-h-28 overflow-y-auto rounded bg-slate-900/90 border border-slate-800 px-2 py-1 space-y-1 text-[10px] font-mono"
                  >
                    {sourceItems.map((item) => (
                      <div
                        key={item.path}
                        className="flex items-center gap-1.5 min-w-0 text-slate-300"
                        title={item.path}
                      >
                        {item.isDir ? (
                          <Folder
                            size={11}
                            className="text-amber-400 shrink-0"
                          />
                        ) : (
                          <FileIcon
                            size={11}
                            className="text-slate-400 shrink-0"
                          />
                        )}
                        <span className="truncate select-text">{item.path}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full transition-all duration-150 ${
                      job.status === "failed"
                        ? "bg-rose-500"
                        : job.status === "completed"
                        ? "bg-emerald-500"
                        : job.status === "paused"
                        ? "bg-amber-500"
                        : "bg-accent-500"
                    }`}
                  />
                </div>

                {((job.skippedFiles ?? 0) > 0 ||
                  (job.overwrittenFiles ?? 0) > 0 ||
                  (job.renamedFiles ?? 0) > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {(job.skippedFiles ?? 0) > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-medium">
                        {format(t.queue.skippedCount, {
                          count: job.skippedFiles ?? 0,
                        })}
                      </span>
                    )}
                    {(job.overwrittenFiles ?? 0) > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-medium">
                        {format(t.queue.overwrittenCount, {
                          count: job.overwrittenFiles ?? 0,
                        })}
                      </span>
                    )}
                    {(job.renamedFiles ?? 0) > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[10px] font-medium">
                        {format(t.queue.renamedCount, {
                          count: job.renamedFiles ?? 0,
                        })}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-[10px] text-slate-400 gap-2">
                  <span className="truncate font-mono text-slate-300">
                    {job.status === "completed"
                      ? format(
                          job.jobType === "copy"
                            ? t.toasts.jobCompletedCopy
                            : job.jobType === "move"
                            ? t.toasts.jobCompletedMove
                            : job.jobType === "trash"
                            ? t.toasts.jobCompletedTrash
                            : t.toasts.jobCompletedDelete,
                          { count: job.processedFiles }
                        )
                      : job.currentFile}
                  </span>
                  <span className="flex items-center gap-1 shrink-0 font-mono">
                    <span>
                      {job.processedFiles}/{job.totalFiles}
                    </span>
                    {job.status === "completed" && (
                      <CheckCircle2 size={11} className="text-emerald-400" />
                    )}
                    {job.status === "failed" && (
                      <AlertCircle size={11} className="text-rose-400" />
                    )}
                    {(job.status === "running" ||
                      job.status === "scanning") && (
                      <Loader2
                        size={11}
                        className="text-accent-400 animate-spin"
                      />
                    )}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
