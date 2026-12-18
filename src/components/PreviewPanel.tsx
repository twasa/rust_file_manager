import React, { useEffect, useState, useMemo, useCallback, useSyncExternalStore } from "react";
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
  FileText,
  PlusCircle,
  ShieldOff,
  Loader2,
  Ban,
} from "lucide-react";
import {
  apiComputeChecksum,
  apiOpenItem,
  apiOpenTerminal,
  apiPrepareArchivePreview,
  apiReadFilePreview,
  apiReadFileChunk,
} from "../api";
import { formatBytes, formatDateTime } from "../utils/formatters";
import {
  INITIAL_TEXT_PREVIEW_BYTES,
  PREVIEW_DEBOUNCE_MS,
  TEXT_CHUNK_LOAD_BYTES,
  evaluatePreviewPolicy,
} from "../utils/previewPolicy";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import { pluginRegistry } from "../plugins/registry";
import type { PreviewNavigationAction } from "../plugins/types";
import "../plugins/builtin";
import { CodePreviewComponent } from "../plugins/builtin/CodePreviewPlugin";
import { ArchivePasswordPrompt } from "./ArchivePasswordPrompt";
import { FileEntryIcon } from "./FileEntryIcon";
import {
  classifyArchivePasswordError,
  normalizeArchivePasswordKey,
  parseVirtualArchivePath,
  putLruCache,
} from "../../plugins/archive-images/archiveImageUtils";
import type {
  FileChecksumResult,
  FileEntry,
  FilePreviewData,
} from "../types";

interface PreviewPanelProps {
  selectedEntries: FileEntry[];
  currentDirPath: string;
  onNotify: (msg: string) => void;
  onNavigatePreview?: (action: PreviewNavigationAction) => void;
  onBatchRename?: () => void;
}

const ARCHIVE_URL_CACHE_CAPACITY = 24;
const preparedArchiveUrlCache = new Map<string, string>();

export function clearPreparedArchiveUrlCache(): void {
  preparedArchiveUrlCache.clear();
}

export const PreviewPanel: React.FC<PreviewPanelProps> = ({
  selectedEntries,
  currentDirPath,
  onNotify,
  onNavigatePreview,
  onBatchRename,
}) => {
  const { t, format } = useTranslation();
  const panelWidth = useAppStore((s) => s.previewPanelWidth);
  const setPanelWidth = useAppStore((s) => s.setPreviewPanelWidth);
  const pluginsConfig = useAppStore((s) => s.pluginsConfig);
  const maxPreviewSizeBytes = useAppStore((s) => s.maxPreviewSizeBytes);
  const previewAllowedExtensions = useAppStore(
    (s) => s.previewAllowedExtensions
  );
  const previewExcludedExtensions = useAppStore(
    (s) => s.previewExcludedExtensions
  );
  const addPreviewAllowedExtension = useAppStore(
    (s) => s.addPreviewAllowedExtension
  );
  const removePreviewExcludedExtension = useAppStore(
    (s) => s.removePreviewExcludedExtension
  );
  const archivePasswords = useAppStore((s) => s.archivePasswords);
  const setArchivePassword = useAppStore((s) => s.setArchivePassword);

  const [preview, setPreview] = useState<FilePreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [textPreviewError, setTextPreviewError] = useState<string | null>(null);
  const [archiveContentUrl, setArchiveContentUrl] = useState<string | null>(null);
  const [archiveContentLoading, setArchiveContentLoading] = useState(false);
  const [archiveContentError, setArchiveContentError] = useState<string | null>(null);
  const [checksum, setChecksum] = useState<FileChecksumResult | null>(null);
  const [loadingHash, setLoadingHash] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [forceLoadExceeded, setForceLoadExceeded] = useState(false);
  const [manualTextPreview, setManualTextPreview] = useState(false);

  const pluginRegistryVersion = useSyncExternalStore(
    pluginRegistry.subscribe,
    pluginRegistry.getVersion
  );

  const singleEntry = selectedEntries.length === 1 ? selectedEntries[0] : null;
  const virtualArchiveParts = useMemo(
    () => (singleEntry ? parseVirtualArchivePath(singleEntry.path) : null),
    [singleEntry?.path]
  );
  const isVirtualArchiveFile = Boolean(
    virtualArchiveParts && virtualArchiveParts.innerPath && !singleEntry?.isDir
  );
  const savedArchivePassword = virtualArchiveParts
    ? archivePasswords[normalizeArchivePasswordKey(virtualArchiveParts.archivePath)]
    : undefined;

  const matchedPlugin = useMemo(() => {
    if (!singleEntry) return null;
    void pluginRegistryVersion;
    return pluginRegistry.findMatchingPlugin(singleEntry, pluginsConfig);
  }, [singleEntry, pluginsConfig, pluginRegistryVersion]);

  const previewDecision = useMemo(() => {
    if (!singleEntry) return null;
    return evaluatePreviewPolicy(singleEntry, {
      matchedPlugin,
      maxPreviewSizeBytes,
      allowedExtensions: previewAllowedExtensions,
      excludedExtensions: previewExcludedExtensions,
    });
  }, [
    singleEntry,
    matchedPlugin,
    maxPreviewSizeBytes,
    previewAllowedExtensions,
    previewExcludedExtensions,
  ]);

  useEffect(() => {
    setChecksum(null);
    setForceLoadExceeded(false);
    setManualTextPreview(false);
    setPreview(null);
    setTextPreviewError(null);
    setLoadingPreview(false);
  }, [singleEntry?.path]);

  useEffect(() => {
    if (!singleEntry || !previewDecision) {
      setPreview(null);
      setTextPreviewError(null);
      setLoadingPreview(false);
      return;
    }

    const shouldReadBackend =
      previewDecision.status === "directory" ||
      manualTextPreview ||
      (previewDecision.status === "auto_preview" &&
        previewDecision.needsTextRead) ||
      (previewDecision.status === "size_exceeded" &&
        forceLoadExceeded &&
        previewDecision.needsTextRead);

    if (!shouldReadBackend) {
      setPreview(null);
      setTextPreviewError(null);
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    const immediate = manualTextPreview || forceLoadExceeded;
    setLoadingPreview(true);
    setTextPreviewError(null);

    const timer = setTimeout(
      () => {
        const req =
          savedArchivePassword !== undefined
            ? apiReadFilePreview(
                singleEntry.path,
                INITIAL_TEXT_PREVIEW_BYTES,
                savedArchivePassword
              )
            : apiReadFilePreview(singleEntry.path, INITIAL_TEXT_PREVIEW_BYTES);
        req
          .then((data) => {
            if (!cancelled) {
              setTextPreviewError(null);
              setPreview(data);
              setLoadingPreview(false);
            }
          })
          .catch((err) => {
            if (!cancelled) {
              setPreview(null);
              setTextPreviewError(String(err));
              setLoadingPreview(false);
            }
          });
      },
      immediate ? 0 : PREVIEW_DEBOUNCE_MS
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    singleEntry?.path,
    previewDecision,
    forceLoadExceeded,
    manualTextPreview,
    savedArchivePassword,
  ]);

  useEffect(() => {
    const decisionAllowed =
      previewDecision !== null &&
      (previewDecision.status === "auto_preview" ||
        (previewDecision.status === "size_exceeded" && forceLoadExceeded));

    if (
      !singleEntry ||
      !decisionAllowed ||
      !isVirtualArchiveFile ||
      !virtualArchiveParts?.innerPath ||
      manualTextPreview ||
      previewDecision.needsTextRead ||
      !previewDecision.plugin
    ) {
      setArchiveContentUrl(null);
      setArchiveContentError(null);
      setArchiveContentLoading(false);
      return;
    }

    const activePlugin = previewDecision.plugin;
    const effectiveArchiveMaxBytes =
      activePlugin.maxFileSizeBytes !== undefined
        ? forceLoadExceeded || activePlugin.bypassSizeLimit
          ? activePlugin.maxFileSizeBytes
          : Math.min(maxPreviewSizeBytes, activePlugin.maxFileSizeBytes)
        : forceLoadExceeded
          ? Math.max(singleEntry.size, maxPreviewSizeBytes)
          : maxPreviewSizeBytes;

    const cacheKey = `${singleEntry.path}\0${savedArchivePassword ?? ""}\0${effectiveArchiveMaxBytes}`;
    const cachedUrl = preparedArchiveUrlCache.get(cacheKey);
    if (cachedUrl) {
      setArchiveContentUrl(cachedUrl);
      setArchiveContentError(null);
      setArchiveContentLoading(false);
      return;
    }

    let cancelled = false;
    setArchiveContentUrl(null);
    setArchiveContentError(null);
    setArchiveContentLoading(true);

    apiPrepareArchivePreview(
      virtualArchiveParts.archivePath,
      virtualArchiveParts.innerPath,
      effectiveArchiveMaxBytes,
      savedArchivePassword
    )
      .then((res) => {
        if (cancelled) return;
        putLruCache(
          preparedArchiveUrlCache,
          cacheKey,
          res.url,
          ARCHIVE_URL_CACHE_CAPACITY
        );
        setArchiveContentUrl(res.url);
        setArchiveContentError(null);
        setArchiveContentLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setArchiveContentUrl(null);
        setArchiveContentError(String(err));
        setArchiveContentLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    singleEntry?.path,
    singleEntry?.size,
    isVirtualArchiveFile,
    virtualArchiveParts,
    previewDecision,
    maxPreviewSizeBytes,
    forceLoadExceeded,
    manualTextPreview,
    savedArchivePassword,
  ]);

  const handleLoadMore = useCallback(async () => {
    if (!singleEntry || !preview || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const currentOffset =
        preview.loadedBytes ?? (preview.textPreview?.length ?? 0);
      const chunk =
        savedArchivePassword !== undefined
          ? await apiReadFileChunk(
              singleEntry.path,
              currentOffset,
              TEXT_CHUNK_LOAD_BYTES,
              savedArchivePassword
            )
          : await apiReadFileChunk(
              singleEntry.path,
              currentOffset,
              TEXT_CHUNK_LOAD_BYTES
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
  }, [singleEntry, preview, isLoadingMore, onNotify, format, t, savedArchivePassword]);

  const activeArchivePasswordError = useMemo(() => {
    if (!isVirtualArchiveFile) return null;
    return (
      classifyArchivePasswordError(archiveContentError) ??
      classifyArchivePasswordError(textPreviewError)
    );
  }, [isVirtualArchiveFile, archiveContentError, textPreviewError]);

  const handleOpenCurrentEntry = useCallback(async () => {
    if (!singleEntry) return;
    try {
      if (isVirtualArchiveFile && savedArchivePassword !== undefined) {
        await apiOpenItem(singleEntry.path, savedArchivePassword);
      } else {
        await apiOpenItem(singleEntry.path);
      }
    } catch (err) {
      const msg = String(err);
      if (isVirtualArchiveFile && classifyArchivePasswordError(msg)) {
        setArchiveContentError(msg);
      } else {
        onNotify(msg);
      }
    }
  }, [singleEntry, isVirtualArchiveFile, savedArchivePassword, onNotify]);

  const handleComputeChecksum = async () => {
    if (!singleEntry) return;
    setLoadingHash(true);
    try {
      const res =
        isVirtualArchiveFile && savedArchivePassword !== undefined
          ? await apiComputeChecksum(singleEntry.path, savedArchivePassword)
          : await apiComputeChecksum(singleEntry.path);
      setChecksum(res);
    } catch (err) {
      const msg = String(err);
      if (isVirtualArchiveFile && classifyArchivePasswordError(msg)) {
        setArchiveContentError(msg);
      } else {
        onNotify(format(t.toasts.checksumFailed, { error: msg }));
      }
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
        className="w-1.5 hover:w-2 bg-transparent hover:bg-accent-500/60 cursor-col-resize absolute left-0 top-0 bottom-0 z-20 transition-all"
        title={t.preview.resizeTooltip}
      />

      {selectedEntries.length > 1 && multiStats && (
        <div className="flex-1 flex flex-col p-4 overflow-y-auto">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800 text-slate-200">
            <div className="p-2 rounded-lg bg-accent-500/15 text-accent-400">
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
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 text-white font-medium text-xs shadow-md transition-colors"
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

      {singleEntry && previewDecision && (
        <div className="flex-1 flex flex-col overflow-hidden min-h-0">
          <div className="p-3.5 border-b border-slate-800 bg-slate-950/40 flex items-start gap-3 shrink-0">
            <div className="p-2 rounded-lg bg-slate-800/80">
              <FileEntryIcon kind={singleEntry.kind} size={24} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white break-all leading-snug">
                {singleEntry.name}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 uppercase">
                {singleEntry.kind === "directory"
                  ? format(t.preview.dirItemCount, {
                      count: preview?.dirItemCount ?? 0,
                    })
                  : `${t.entryKinds[singleEntry.kind] || singleEntry.kind} • ${formatBytes(
                      singleEntry.size
                    )}`}
              </div>
            </div>
          </div>

          <div className="p-3.5 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">{t.preview.modifiedTime}</span>
              <span className="text-slate-200 font-mono">
                {formatDateTime(singleEntry.modifiedMs)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] gap-2">
              <span className="text-slate-400 shrink-0">
                {t.preview.fullPath}
              </span>
              <span
                className="text-slate-300 font-mono truncate"
                title={singleEntry.path}
              >
                {singleEntry.path}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pt-1.5">
              <button
                type="button"
                onClick={handleOpenCurrentEntry}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
              >
                <ExternalLink size={12} />
                <span>{t.common.open}</span>
              </button>
              <button
                type="button"
                onClick={() => apiOpenTerminal(singleEntry.path)}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
              >
                <Terminal size={12} />
                <span>{t.common.terminal}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(singleEntry.path);
                  onNotify(
                    format(t.toasts.pathCopied, { path: singleEntry.path })
                  );
                }}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                title={t.preview.copyPathTooltip}
              >
                <CopyCheck size={13} />
              </button>
            </div>

            {singleEntry.kind !== "directory" && (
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
            {previewDecision.status === "directory" ? (
              <div className="text-slate-400 text-center py-8">
                {t.preview.doubleClickToEnter}
              </div>
            ) : isVirtualArchiveFile &&
              virtualArchiveParts &&
              activeArchivePasswordError ? (
              <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
                <ArchivePasswordPrompt
                  invalid={activeArchivePasswordError === "invalid"}
                  onUnlock={(pw) =>
                    setArchivePassword(virtualArchiveParts.archivePath, pw)
                  }
                />
              </div>
            ) : manualTextPreview ? (
              loadingPreview ? (
                <div className="flex-1 flex items-center justify-center gap-2 text-slate-400 text-xs">
                  <Loader2 size={14} className="animate-spin text-cyan-400" />
                  <span>{t.preview.loadingPreview}</span>
                </div>
              ) : preview?.isBinary ? (
                <div className="p-4 m-3 rounded-lg bg-slate-950/80 border border-slate-800 text-slate-300 text-xs space-y-2.5">
                  <div className="flex items-center gap-2 font-medium text-amber-300">
                    <Ban size={15} className="shrink-0" />
                    <span>{t.preview.binaryDetectedTitle}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {t.preview.binaryDetectedHint}
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenCurrentEntry}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition-colors"
                  >
                    {t.preview.openWithDefaultBtn}
                  </button>
                </div>
              ) : preview ? (
                <CodePreviewComponent
                  entry={singleEntry}
                  previewData={preview}
                  onNotify={onNotify}
                  onLoadMore={handleLoadMore}
                  isLoadingMore={isLoadingMore}
                  hasMore={preview.hasMore}
                />
              ) : textPreviewError ? (
                <div className="p-4 m-3 rounded-lg bg-slate-950/80 border border-slate-800 text-slate-300 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-medium text-amber-300">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>{t.plugins.archiveImages.loadFailed}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 break-all leading-relaxed">
                    {textPreviewError}
                  </p>
                </div>
              ) : null
            ) : previewDecision.status === "excluded" ? (
              <div className="p-4 m-3 rounded-lg bg-slate-950/70 border border-slate-700/80 text-slate-200 text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-medium text-amber-300">
                  <ShieldOff size={15} className="shrink-0" />
                  <span>
                    {format(t.preview.excludedTitle, {
                      ext: previewDecision.ext,
                    })}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.preview.excludedHint}
                </p>
                <div className="flex flex-col gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setManualTextPreview(true)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium transition-colors"
                  >
                    <FileText size={13} />
                    <span>{t.preview.previewAsTextBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      removePreviewExcludedExtension(previewDecision.ext);
                      onNotify(
                        format(t.preview.removedExcludedExtToast, {
                          ext: previewDecision.ext,
                        })
                      );
                    }}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium transition-colors"
                  >
                    <PlusCircle size={13} />
                    <span>
                      {format(t.preview.removeExtFromExcludedBtn, {
                        ext: previewDecision.ext,
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenCurrentEntry}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors"
                  >
                    {t.preview.openWithDefaultBtn}
                  </button>
                </div>
              </div>
            ) : previewDecision.status === "unlisted" ? (
              <div className="p-4 m-3 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-200 text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-medium text-slate-200">
                  <FileText size={15} className="text-slate-400 shrink-0" />
                  <span>
                    {previewDecision.ext
                      ? format(t.preview.unlistedTitle, {
                          ext: previewDecision.ext,
                        })
                      : t.preview.unlistedNoExtTitle}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.preview.unlistedHint}
                </p>
                <div className="flex flex-col gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setManualTextPreview(true)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium transition-colors"
                  >
                    <FileText size={13} />
                    <span>{t.preview.previewAsTextBtn}</span>
                  </button>
                  {previewDecision.ext && (
                    <button
                      type="button"
                      onClick={() => {
                        addPreviewAllowedExtension(previewDecision.ext);
                        onNotify(
                          format(t.preview.addedExtToast, {
                            ext: previewDecision.ext,
                          })
                        );
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium transition-colors"
                    >
                      <PlusCircle size={13} />
                      <span>
                        {format(t.preview.addExtToAllowedBtn, {
                          ext: previewDecision.ext,
                        })}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenCurrentEntry}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors"
                  >
                    {t.preview.openWithDefaultBtn}
                  </button>
                </div>
              </div>
            ) : previewDecision.status === "size_exceeded" &&
              !forceLoadExceeded ? (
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
                    onClick={handleOpenCurrentEntry}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors"
                  >
                    {t.preview.openWithDefaultBtn}
                  </button>
                </div>
              </div>
            ) : !previewDecision.needsTextRead && previewDecision.plugin ? (
              <previewDecision.plugin.component
                entry={singleEntry}
                previewData={null}
                onNotify={onNotify}
                onNavigatePreview={onNavigatePreview}
                contentUrl={isVirtualArchiveFile ? archiveContentUrl : undefined}
                contentLoading={isVirtualArchiveFile ? archiveContentLoading : false}
                contentError={isVirtualArchiveFile ? archiveContentError : null}
              />
            ) : textPreviewError && !loadingPreview ? (
              <div className="p-4 m-3 rounded-lg bg-slate-950/80 border border-slate-800 text-slate-300 text-xs space-y-2">
                <div className="flex items-center gap-2 font-medium text-amber-300">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{t.plugins.archiveImages.loadFailed}</span>
                </div>
                <p className="text-[11px] text-slate-400 break-all leading-relaxed">
                  {textPreviewError}
                </p>
              </div>
            ) : loadingPreview || !preview ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-slate-400 text-xs">
                <Loader2 size={14} className="animate-spin text-cyan-400" />
                <span>{t.preview.loadingPreview}</span>
              </div>
            ) : preview.isBinary ? (
              <div className="p-4 m-3 rounded-lg bg-slate-950/80 border border-slate-800 text-slate-300 text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-medium text-amber-300">
                  <Ban size={15} className="shrink-0" />
                  <span>{t.preview.binaryDetectedTitle}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.preview.binaryDetectedHint}
                </p>
              </div>
            ) : previewDecision.plugin ? (
              <previewDecision.plugin.component
                entry={singleEntry}
                previewData={preview}
                onNotify={onNotify}
                onLoadMore={handleLoadMore}
                isLoadingMore={isLoadingMore}
                hasMore={preview.hasMore}
              />
            ) : (
              <CodePreviewComponent
                entry={singleEntry}
                previewData={preview}
                onNotify={onNotify}
                onLoadMore={handleLoadMore}
                isLoadingMore={isLoadingMore}
                hasMore={preview.hasMore}
              />
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
