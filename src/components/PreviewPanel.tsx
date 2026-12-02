import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  Hash,
  ExternalLink,
  Terminal,
  CopyCheck,
  Layers,
  Edit3,
  Copy,
  Folder,
  AlertTriangle,
} from "lucide-react";
import {
  apiComputeChecksum,
  apiOpenItem,
  apiOpenTerminal,
  apiReadFilePreview,
  apiReadFileChunk,
} from "../api";
import { formatBytes, formatDateTime } from "../utils/formatters";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import { pluginRegistry } from "../plugins/registry";
import "../plugins/builtin";
import { FileEntryIcon } from "./FileEntryIcon";
import type {
  FileChecksumResult,
  FileEntry,
  FilePreviewData,
} from "../types";

interface PreviewPanelProps {
  selectedEntries: FileEntry[];
  currentDirPath: string;
  onNotify: (msg: string) => void;
  onBatchRename?: () => void;
}

export const PreviewPanel: React.FC<PreviewPanelProps> = ({
  selectedEntries,
  currentDirPath,
  onNotify,
  onBatchRename,
}) => {
  const { t, format } = useTranslation();
  const panelWidth = useAppStore((s) => s.previewPanelWidth);
  const setPanelWidth = useAppStore((s) => s.setPreviewPanelWidth);
  const pluginsConfig = useAppStore((s) => s.pluginsConfig);
  const maxPreviewSizeBytes = useAppStore((s) => s.maxPreviewSizeBytes);

  const [preview, setPreview] = useState<FilePreviewData | null>(null);
  const [checksum, setChecksum] = useState<FileChecksumResult | null>(null);
  const [loadingHash, setLoadingHash] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [forceLoadExceeded, setForceLoadExceeded] = useState(false);

  const singleEntry = selectedEntries.length === 1 ? selectedEntries[0] : null;

  useEffect(() => {
    setChecksum(null);
    setForceLoadExceeded(false);
    if (!singleEntry) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    apiReadFilePreview(singleEntry.path, maxPreviewSizeBytes)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [singleEntry?.path, maxPreviewSizeBytes]);

  const handleLoadMore = useCallback(async () => {
    if (!singleEntry || !preview || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const currentOffset =
        preview.loadedBytes || (preview.textPreview?.length ?? 0);
      const chunk = await apiReadFileChunk(
        singleEntry.path,
        currentOffset,
        64 * 1024
      );
      setPreview((prev) => {
        if (!prev) return prev;
        const newText = (prev.textPreview || "") + chunk.content;
        return {
          ...prev,
          textPreview: newText,
          totalLines: newText.split("\n").length,
          hasMore: chunk.hasMore,
          loadedBytes: (prev.loadedBytes || 0) + chunk.bytesRead,
        };
      });
    } catch (err) {
      onNotify(format(t.toasts.loadMoreFailed, { error: String(err) }));
    } finally {
      setIsLoadingMore(false);
    }
  }, [singleEntry, preview, isLoadingMore, onNotify, format, t]);

  const handleComputeChecksum = async () => {
    if (!singleEntry) return;
    setLoadingHash(true);
    try {
      const res = await apiComputeChecksum(singleEntry.path);
      setChecksum(res);
    } catch (err) {
      onNotify(format(t.toasts.checksumFailed, { error: String(err) }));
    } finally {
      setLoadingHash(false);
    }
  };

  const handleMouseDownResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const handleMouseMove = (moveEvent: MouseEvent) => {
      const newWidth = window.innerWidth - moveEvent.clientX;
      setPanelWidth(newWidth);
    };
    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const matchedPlugin = useMemo(() => {
    if (!singleEntry) return null;
    return pluginRegistry.findMatchingPlugin(singleEntry, pluginsConfig);
  }, [singleEntry, pluginsConfig]);

  const multiStats = useMemo(() => {
    if (selectedEntries.length <= 1) return null;
    let totalSize = 0;
    let fileCount = 0;
    let dirCount = 0;
    const kindCounts: Record<string, number> = {};

    for (const item of selectedEntries) {
      totalSize += item.size;
      if (item.isDir) {
        dirCount++;
      } else {
        fileCount++;
      }
      kindCounts[item.kind] = (kindCounts[item.kind] || 0) + 1;
    }

    return {
      totalItems: selectedEntries.length,
      totalSize,
      fileCount,
      dirCount,
      kindCounts,
    };
  }, [selectedEntries]);

  return (
    <aside
      style={{ width: `${panelWidth}px` }}
      className="border-l border-slate-800 bg-slate-900/80 flex flex-col overflow-hidden shrink-0 text-xs relative select-none"
    >
      <div
        onMouseDown={handleMouseDownResize}
        className="w-1.5 hover:w-2 bg-transparent hover:bg-blue-500/60 cursor-col-resize absolute left-0 top-0 bottom-0 z-20 transition-all"
        title={t.preview.resizeTooltip}
      />

      {selectedEntries.length > 1 && multiStats && (
        <div className="flex-1 flex flex-col p-4 overflow-y-auto">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800 text-slate-200">
            <div className="p-2 rounded-lg bg-blue-500/15 text-blue-400">
              <Layers size={22} />
            </div>
            <div>
              <div className="font-semibold text-sm">
                {format(t.preview.selectedItemsCount, {
                  count: multiStats.totalItems,
                })}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {format(t.preview.totalSize, {
                  size: formatBytes(multiStats.totalSize),
                })}
              </div>
            </div>
          </div>

          <div className="py-3.5 space-y-2 border-b border-slate-800 text-[11px]">
            <div className="text-slate-400 font-medium">{t.preview.contains}</div>
            <div className="grid grid-cols-2 gap-2 text-slate-300">
              <div className="p-2 rounded bg-slate-950/60 border border-slate-800/80">
                <span className="text-slate-400">{t.preview.fileCount}</span>
                <span className="font-mono font-semibold text-white ml-1">
                  {multiStats.fileCount}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-950/60 border border-slate-800/80">
                <span className="text-slate-400">{t.preview.dirCount}</span>
                <span className="font-mono font-semibold text-white ml-1">
                  {multiStats.dirCount}
                </span>
              </div>
            </div>

            <div className="pt-2 text-slate-400 font-medium">
              {t.preview.typeDistribution}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(multiStats.kindCounts).map(([kind, count]) => (
                <span
                  key={kind}
                  className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700/60 text-slate-300 text-[10px]"
                >
                  {(t.entryKinds as Record<string, string>)[kind] || kind}:{" "}
                  <strong className="text-white">{count}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="pt-4 space-y-2">
            <div className="text-slate-400 font-medium mb-1">
              {t.preview.batchActions}
            </div>
            {onBatchRename && (
              <button
                type="button"
                onClick={onBatchRename}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs shadow-md transition-colors"
              >
                <Edit3 size={14} />
                <span>{t.preview.openBatchRename}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const paths = selectedEntries.map((e) => e.path).join("\n");
                navigator.clipboard.writeText(paths);
                onNotify(
                  format(t.toasts.pathsCopiedCount, {
                    count: selectedEntries.length,
                  })
                );
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition-colors"
            >
              <CopyCheck size={14} />
              <span>{t.preview.copyAllPaths}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const names = selectedEntries.map((e) => e.name).join("\n");
                navigator.clipboard.writeText(names);
                onNotify(
                  format(t.toasts.namesCopiedCount, {
                    count: selectedEntries.length,
                  })
                );
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition-colors"
            >
              <Copy size={14} />
              <span>{t.preview.copyAllNames}</span>
            </button>
          </div>
        </div>
      )}

      {selectedEntries.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
          <Folder size={36} className="mb-2.5 text-slate-600 opacity-60" />
          <div className="font-semibold text-slate-300 mb-1">
            {t.preview.noSelectionTitle}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed max-w-[220px]">
            {t.preview.noSelectionHint}
          </p>
          {currentDirPath && (
            <div className="mt-4 pt-3 border-t border-slate-800/80 w-full text-left">
              <span className="text-[10px] text-slate-400 block mb-1">
                {t.preview.currentDirectory}
              </span>
              <div
                className="font-mono text-[10px] text-slate-300 break-all bg-slate-950 p-2 rounded border border-slate-800"
                title={currentDirPath}
              >
                {currentDirPath}
              </div>
            </div>
          )}
        </div>
      )}

      {singleEntry && preview && (
        <div className="flex-1 flex flex-col overflow-hidden min-h-0">
          <div className="p-3.5 border-b border-slate-800 bg-slate-950/40 flex items-start gap-3 shrink-0">
            <div className="p-2 rounded-lg bg-slate-800/80">
              <FileEntryIcon kind={preview.kind} size={24} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white break-all leading-snug">
                {preview.name}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 uppercase">
                {preview.kind === "directory"
                  ? format(t.preview.dirItemCount, {
                      count: preview.dirItemCount ?? 0,
                    })
                  : `${t.entryKinds[preview.kind] || preview.kind} • ${formatBytes(
                      preview.size
                    )}`}
              </div>
            </div>
          </div>

          <div className="p-3.5 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">{t.preview.modifiedTime}</span>
              <span className="text-slate-200 font-mono">
                {formatDateTime(preview.modifiedMs)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] gap-2">
              <span className="text-slate-400 shrink-0">
                {t.preview.fullPath}
              </span>
              <span
                className="text-slate-300 font-mono truncate"
                title={preview.path}
              >
                {preview.path}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pt-1.5">
              <button
                type="button"
                onClick={() => apiOpenItem(preview.path)}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
              >
                <ExternalLink size={12} />
                <span>{t.common.open}</span>
              </button>
              <button
                type="button"
                onClick={() => apiOpenTerminal(preview.path)}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
              >
                <Terminal size={12} />
                <span>{t.common.terminal}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(preview.path);
                  onNotify(format(t.toasts.pathCopied, { path: preview.path }));
                }}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                title={t.preview.copyPathTooltip}
              >
                <CopyCheck size={13} />
              </button>
            </div>

            {preview.kind !== "directory" && (
              <div className="pt-1">
                {!checksum ? (
                  <button
                    type="button"
                    disabled={loadingHash}
                    onClick={handleComputeChecksum}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px]"
                  >
                    <Hash size={12} />
                    <span>
                      {loadingHash
                        ? t.preview.computingHash
                        : t.preview.computeHashBtn}
                    </span>
                  </button>
                ) : (
                  <div className="p-2 rounded bg-slate-950 border border-slate-800 space-y-1 font-mono text-[10px]">
                    <div className="text-emerald-400 font-sans font-medium flex justify-between">
                      <span>{t.preview.fileChecksums}</span>
                      <span>{checksum.elapsedMs} ms</span>
                    </div>
                    <div className="break-all text-slate-300">
                      <span className="text-slate-400">CRC32: </span>
                      {checksum.crc32}
                    </div>
                    <div className="break-all text-slate-300">
                      <span className="text-slate-400">MD5: </span>
                      {checksum.md5}
                    </div>
                    <div className="break-all text-slate-300">
                      <span className="text-slate-400">SHA256: </span>
                      {checksum.sha256}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
            {preview.kind === "directory" ? (
              <div className="text-slate-400 text-center py-8">
                {t.preview.doubleClickToEnter}
              </div>
            ) : singleEntry.size > maxPreviewSizeBytes && !forceLoadExceeded ? (
              <div className="p-4 m-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle
                    size={16}
                    className="text-amber-400 shrink-0"
                  />
                  <span>
                    {format(t.preview.sizeExceededTitle, {
                      size: formatBytes(singleEntry.size),
                      limit: formatBytes(maxPreviewSizeBytes),
                    })}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.preview.sizeExceededHint}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setForceLoadExceeded(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[11px] font-medium transition-colors"
                  >
                    {t.preview.forceLoadBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => apiOpenItem(singleEntry.path)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors"
                  >
                    {t.preview.openWithDefaultBtn}
                  </button>
                </div>
              </div>
            ) : matchedPlugin ? (
              <matchedPlugin.component
                entry={singleEntry}
                previewData={preview}
                onNotify={onNotify}
                onLoadMore={handleLoadMore}
                isLoadingMore={isLoadingMore}
                hasMore={preview.hasMore}
              />
            ) : preview.isBinary ? (
              <div className="text-slate-400 text-center py-8 p-4">
                {t.preview.binaryOrNoPlugin}
                <div className="text-[11px] text-slate-400 mt-2">
                  {t.preview.binaryOrNoPluginHint}
                </div>
              </div>
            ) : preview.textPreview !== null ? (
              <div className="flex-1 overflow-auto p-3 bg-slate-950 font-mono text-xs text-slate-300">
                <pre className="whitespace-pre-wrap break-words select-text">
                  {preview.textPreview || t.preview.emptyFile}
                </pre>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </aside>
  );
};
