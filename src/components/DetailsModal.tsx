import React, { useEffect, useState, useCallback } from "react";
import {
  X,
  Info,
  Files,
  Copy,
  Check,
  ExternalLink,
  Terminal,
  Loader2,
  Link2,
  Hash,
  FolderOpen,
} from "lucide-react";
import {
  apiCalculateDirStats,
  apiCalculateMultiItemStats,
  apiComputeChecksum,
  apiGetItemDetailedInfo,
  apiOpenItem,
  apiOpenTerminal,
  apiRevealInShell,
} from "../api";
import { useTranslation } from "../i18n";
import { formatBytes, formatDateTime } from "../utils/formatters";
import { FileEntryIcon } from "./FileEntryIcon";
import type { DirStats, FileChecksumResult, ItemDetailedInfo } from "../types";

interface DetailsModalProps {
  visible: boolean;
  targetPaths: string[];
  isCurrentDir?: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const DetailsModal: React.FC<DetailsModalProps> = ({
  visible,
  targetPaths,
  isCurrentDir = false,
  onClose,
  onNotify,
}) => {
  const { t, format } = useTranslation();
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [itemInfo, setItemInfo] = useState<ItemDetailedInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [calculatingStats, setCalculatingStats] = useState(false);
  const [dirStats, setDirStats] = useState<DirStats | null>(null);

  const [activeTab, setActiveTab] = useState<"general" | "checksum">("general");
  const [checksum, setChecksum] = useState<FileChecksumResult | null>(null);
  const [calculatingChecksum, setCalculatingChecksum] = useState(false);

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const isMulti = targetPaths.length > 1;
  const singlePath = targetPaths[0] || "";

  useEffect(() => {
    if (!visible || targetPaths.length === 0) {
      setItemInfo(null);
      setDirStats(null);
      setChecksum(null);
      setErrorMsg(null);
      setActiveTab("general");
      return;
    }

    let isCancelled = false;

    if (!isMulti) {
      setLoadingInfo(true);
      setErrorMsg(null);
      apiGetItemDetailedInfo(singlePath)
        .then((info) => {
          if (isCancelled) return;
          setItemInfo(info);
          setLoadingInfo(false);

          if (info.isDir) {
            setCalculatingStats(true);
            apiCalculateDirStats(singlePath)
              .then((stats) => {
                if (!isCancelled) {
                  setDirStats(stats);
                  setCalculatingStats(false);
                }
              })
              .catch(() => {
                if (!isCancelled) setCalculatingStats(false);
              });
          }
        })
        .catch((err) => {
          if (isCancelled) return;
          setErrorMsg(String(err));
          setLoadingInfo(false);
        });
    } else {
      setItemInfo(null);
      setCalculatingStats(true);
      apiCalculateMultiItemStats(targetPaths)
        .then((stats) => {
          if (!isCancelled) {
            setDirStats(stats);
            setCalculatingStats(false);
          }
        })
        .catch(() => {
          if (!isCancelled) setCalculatingStats(false);
        });
    }

    return () => {
      isCancelled = true;
    };
  }, [visible, targetPaths, isMulti, singlePath]);

  const handleComputeChecksum = useCallback(async () => {
    if (!singlePath || itemInfo?.isDir) return;
    setCalculatingChecksum(true);
    try {
      const res = await apiComputeChecksum(singlePath);
      setChecksum(res);
    } catch (err) {
      onNotify(format(t.toasts.checksumFailed, { error: String(err) }));
    } finally {
      setCalculatingChecksum(false);
    }
  }, [singlePath, itemInfo?.isDir, onNotify, format, t]);

  useEffect(() => {
    if (
      activeTab === "checksum" &&
      !checksum &&
      !calculatingChecksum &&
      itemInfo &&
      !itemInfo.isDir
    ) {
      handleComputeChecksum();
    }
  }, [activeTab, checksum, calculatingChecksum, itemInfo, handleComputeChecksum]);

  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [visible, onClose]);

  const copyToClipboard = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 1800);
  };

  if (!visible) return null;

  const localizedTypeLabel = itemInfo
    ? itemInfo.extension
      ? `${itemInfo.extension.toUpperCase()} (${
          t.entryKinds[itemInfo.kind] || itemInfo.typeDescription
        })`
      : t.entryKinds[itemInfo.kind] || itemInfo.typeDescription
    : "";

  const titleText = isMulti
    ? format(t.detailsModal.titleMulti, { count: targetPaths.length })
    : isCurrentDir
    ? format(t.detailsModal.titleCurrentDir, {
        name: itemInfo?.name || t.fileTable.folder,
      })
    : itemInfo?.isDir
    ? format(t.detailsModal.titleFolder, { name: itemInfo.name })
    : format(t.detailsModal.titleFile, {
        name: itemInfo?.name || singlePath.split("/").pop() || t.fileTable.file,
      });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-100 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {isMulti ? (
              <Files size={18} className="text-purple-400 shrink-0" />
            ) : itemInfo ? (
              <FileEntryIcon kind={itemInfo.kind} size={20} />
            ) : (
              <Info size={18} className="text-sky-400 shrink-0" />
            )}
            <h2 className="text-sm font-semibold truncate text-white">
              {titleText}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title={t.detailsModal.closeEscTooltip}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        {!isMulti && itemInfo && !itemInfo.isDir && (
          <div className="px-4 border-b border-slate-800 bg-slate-950/30 flex gap-4 text-xs font-medium">
            <button
              type="button"
              data-testid="details-tab-general"
              onClick={() => setActiveTab("general")}
              className={`py-2 border-b-2 transition-colors ${
                activeTab === "general"
                  ? "border-accent-500 text-accent-400 font-semibold"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {t.detailsModal.tabGeneral}
            </button>
            <button
              type="button"
              data-testid="details-tab-checksum"
              onClick={() => setActiveTab("checksum")}
              className={`py-2 border-b-2 flex items-center gap-1.5 transition-colors ${
                activeTab === "checksum"
                  ? "border-accent-500 text-accent-400 font-semibold"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Hash size={13} />
              <span>{t.detailsModal.tabChecksum}</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-4 space-y-3.5 text-xs overflow-y-auto max-h-[68vh]">
          {loadingInfo ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 size={24} className="animate-spin text-accent-400" />
              <span>{t.detailsModal.loadingDetails}</span>
            </div>
          ) : errorMsg ? (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300">
              {format(t.detailsModal.loadFailed, { error: errorMsg })}
            </div>
          ) : activeTab === "general" ? (
            <>
              {!isMulti && itemInfo && (
                <>
                  <div className="flex items-start gap-3 pb-3 border-b border-slate-800">
                    <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50 shrink-0">
                      <FileEntryIcon kind={itemInfo.kind} size={28} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-white break-all select-text">
                        {itemInfo.name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {localizedTypeLabel}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-y-2.5 text-[11.5px] items-baseline">
                    <span className="text-slate-400">
                      {t.detailsModal.fileType}
                    </span>
                    <span className="col-span-2 text-slate-200 font-medium">
                      {localizedTypeLabel}
                    </span>

                    <span className="text-slate-400">
                      {t.detailsModal.location}
                    </span>
                    <div className="col-span-2 flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-slate-300 font-mono text-[11px] truncate select-text"
                        title={itemInfo.parentPath}
                      >
                        {itemInfo.parentPath || "/"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(itemInfo.parentPath, "parentPath")
                        }
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
                        title={t.detailsModal.copyParentPathTooltip}
                      >
                        {copiedField === "parentPath" ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                    </div>

                    <span className="text-slate-400">
                      {t.detailsModal.filePath}
                    </span>
                    <div className="col-span-2 flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-slate-300 font-mono text-[11px] truncate select-text"
                        title={itemInfo.path}
                      >
                        {itemInfo.path}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(itemInfo.path, "fullPath")}
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
                        title={t.detailsModal.copyFullPathTooltip}
                      >
                        {copiedField === "fullPath" ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                    </div>

                    {itemInfo.isSymlink && itemInfo.symlinkTarget && (
                      <>
                        <span className="text-slate-400 flex items-center gap-1">
                          <Link2 size={12} className="text-cyan-400" />
                          <span>{t.detailsModal.symlinkTarget}</span>
                        </span>
                        <div className="col-span-2 flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-cyan-300 font-mono text-[11px] truncate select-text"
                            title={itemInfo.symlinkTarget}
                          >
                            {itemInfo.symlinkTarget}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(
                                itemInfo.symlinkTarget!,
                                "symlinkTarget"
                              )
                            }
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
                            title={t.detailsModal.copySymlinkTooltip}
                          >
                            {copiedField === "symlinkTarget" ? (
                              <Check size={12} className="text-emerald-400" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </>
                    )}

                    <span className="text-slate-400">
                      {t.detailsModal.fileSize}
                    </span>
                    <div className="col-span-2 flex items-center gap-2">
                      {itemInfo.isDir ? (
                        calculatingStats ? (
                          <span className="flex items-center gap-1.5 text-accent-400">
                            <Loader2 size={12} className="animate-spin" />
                            <span>{t.detailsModal.calculating}</span>
                          </span>
                        ) : dirStats ? (
                          <span className="font-mono text-slate-200">
                            {formatBytes(dirStats.totalBytes)}{" "}
                            <span className="text-slate-400 text-[10.5px]">
                              ({dirStats.totalBytes.toLocaleString()}{" "}
                              {t.common.bytes})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )
                      ) : (
                        <span className="font-mono text-slate-200">
                          {formatBytes(itemInfo.size)}{" "}
                          <span className="text-slate-400 text-[10.5px]">
                            ({itemInfo.size.toLocaleString()} {t.common.bytes})
                          </span>
                        </span>
                      )}
                    </div>

                    {itemInfo.isDir && (
                      <>
                        <span className="text-slate-400">
                          {t.detailsModal.contains}
                        </span>
                        <div className="col-span-2 flex items-center gap-2">
                          {calculatingStats ? (
                            <span className="flex items-center gap-1.5 text-accent-400">
                              <Loader2 size={12} className="animate-spin" />
                              <span>{t.detailsModal.countingDir}</span>
                            </span>
                          ) : dirStats ? (
                            <span className="text-slate-200 font-medium">
                              {format(t.detailsModal.filesAndDirs, {
                                files: dirStats.totalFiles.toLocaleString(),
                                dirs: dirStats.totalDirs.toLocaleString(),
                              })}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="border-t border-slate-800 my-1" />

                  <div className="grid grid-cols-3 gap-y-2 text-[11.5px]">
                    <span className="text-slate-400">
                      {t.detailsModal.created}
                    </span>
                    <span className="col-span-2 text-slate-300 font-mono">
                      {formatDateTime(itemInfo.createdMs)}
                    </span>

                    <span className="text-slate-400">
                      {t.detailsModal.modified}
                    </span>
                    <span className="col-span-2 text-slate-300 font-mono">
                      {formatDateTime(itemInfo.modifiedMs)}
                    </span>

                    <span className="text-slate-400">
                      {t.detailsModal.accessed}
                    </span>
                    <span className="col-span-2 text-slate-300 font-mono">
                      {formatDateTime(itemInfo.accessedMs)}
                    </span>
                  </div>

                  <div className="border-t border-slate-800 my-1" />

                  <div className="flex items-center gap-4 text-[11.5px]">
                    <span className="text-slate-400">
                      {t.detailsModal.attributes}
                    </span>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 cursor-default">
                        <input
                          type="checkbox"
                          checked={itemInfo.isReadonly}
                          readOnly
                          className="rounded border-slate-700 bg-slate-800 text-accent-500 focus:ring-0"
                        />
                        <span
                          className={
                            itemInfo.isReadonly
                              ? "text-amber-300"
                              : "text-slate-400"
                          }
                        >
                          {t.detailsModal.isReadOnly}
                        </span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-default">
                        <input
                          type="checkbox"
                          checked={itemInfo.isHidden}
                          readOnly
                          className="rounded border-slate-700 bg-slate-800 text-accent-500 focus:ring-0"
                        />
                        <span
                          className={
                            itemInfo.isHidden
                              ? "text-cyan-300"
                              : "text-slate-400"
                          }
                        >
                          {t.detailsModal.isHidden}
                        </span>
                      </label>
                      {itemInfo.isSymlink && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                          {t.detailsModal.isSymlink}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {isMulti && (
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
                    <div className="p-2.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400 shrink-0">
                      <Files size={28} />
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-white">
                        {format(t.common.selectedCount, {
                          count: targetPaths.length,
                        })}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t.detailsModal.multiSummarySubtitle}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-y-2.5 text-[11.5px] items-baseline">
                    <span className="text-slate-400">
                      {t.detailsModal.selectedCountLabel}
                    </span>
                    <span className="col-span-2 text-slate-200 font-semibold">
                      {format(t.detailsModal.filesAndFoldersCount, {
                        count: targetPaths.length,
                      })}
                    </span>

                    <span className="text-slate-400">
                      {t.detailsModal.totalSizeLabel}
                    </span>
                    <div className="col-span-2 flex items-center gap-2">
                      {calculatingStats ? (
                        <span className="flex items-center gap-1.5 text-accent-400">
                          <Loader2 size={12} className="animate-spin" />
                          <span>{t.detailsModal.calculatingTotalSize}</span>
                        </span>
                      ) : dirStats ? (
                        <span className="font-mono text-slate-200 font-semibold">
                          {formatBytes(dirStats.totalBytes)}{" "}
                          <span className="text-slate-400 text-[10.5px]">
                            ({dirStats.totalBytes.toLocaleString()}{" "}
                            {t.common.bytes})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </div>

                    <span className="text-slate-400">
                      {t.detailsModal.totalContentsLabel}
                    </span>
                    <div className="col-span-2">
                      {calculatingStats ? (
                        <span className="flex items-center gap-1.5 text-accent-400">
                          <Loader2 size={12} className="animate-spin" />
                          <span>{t.detailsModal.calculating}</span>
                        </span>
                      ) : dirStats ? (
                        <span className="text-slate-200 font-medium">
                          {format(t.detailsModal.filesAndDirs, {
                            files: dirStats.totalFiles.toLocaleString(),
                            dirs: dirStats.totalDirs.toLocaleString(),
                          })}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-800 my-1" />

                  <div>
                    <div className="text-slate-400 text-[11px] mb-1.5">
                      {t.detailsModal.itemsPreviewLabel}
                    </div>
                    <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 max-h-36 overflow-y-auto space-y-1">
                      {targetPaths.slice(0, 8).map((p, idx) => (
                        <div
                          key={idx}
                          className="font-mono text-[10.5px] text-slate-300 truncate"
                          title={p}
                        >
                          {p}
                        </div>
                      ))}
                      {targetPaths.length > 8 && (
                        <div className="text-[10px] text-slate-500 italic pt-1">
                          {format(t.detailsModal.moreItemsOmitted, {
                            count: targetPaths.length - 8,
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium text-[11.5px]">
                  {t.detailsModal.checksumHeader}
                </span>
                <button
                  type="button"
                  disabled={calculatingChecksum}
                  onClick={handleComputeChecksum}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] disabled:opacity-40"
                >
                  {calculatingChecksum ? (
                    <Loader2 size={12} className="animate-spin text-accent-400" />
                  ) : (
                    <Hash size={12} />
                  )}
                  <span>
                    {calculatingChecksum
                      ? t.detailsModal.calculating
                      : t.detailsModal.recalculate}
                  </span>
                </button>
              </div>

              {calculatingChecksum ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Loader2
                    size={24}
                    className="animate-spin text-emerald-400"
                  />
                  <span>{t.detailsModal.calculatingChecksums}</span>
                </div>
              ) : checksum ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-emerald-400">
                        SHA-256
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(checksum.sha256, "sha256")
                        }
                        className="flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-white"
                      >
                        {copiedField === "sha256" ? (
                          <>
                            <Check size={11} className="text-emerald-400" />
                            <span className="text-emerald-400">
                              {t.common.copied}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} />
                            <span>{t.common.copy}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-200 break-all select-text">
                      {checksum.sha256}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-accent-400">MD5</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(checksum.md5, "md5")}
                        className="flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-white"
                      >
                        {copiedField === "md5" ? (
                          <>
                            <Check size={11} className="text-emerald-400" />
                            <span className="text-emerald-400">
                              {t.common.copied}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} />
                            <span>{t.common.copy}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-200 break-all select-text">
                      {checksum.md5}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-amber-400">
                        CRC32
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(checksum.crc32, "crc32")}
                        className="flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-white"
                      >
                        {copiedField === "crc32" ? (
                          <>
                            <Check size={11} className="text-emerald-400" />
                            <span className="text-emerald-400">
                              {t.common.copied}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} />
                            <span>{t.common.copy}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-200 break-all select-text">
                      {checksum.crc32.toUpperCase()}
                    </div>
                  </div>

                  <div className="text-[10.5px] text-slate-500 text-right">
                    {format(t.detailsModal.elapsedTime, {
                      ms: checksum.elapsedMs,
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            {!isMulti && itemInfo && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    apiRevealInShell(itemInfo.path).catch(console.error)
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition-colors"
                  title={t.detailsModal.revealInExplorerTooltip}
                >
                  <FolderOpen size={12} className="text-amber-400" />
                  <span>{t.detailsModal.revealInExplorer}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    apiOpenTerminal(itemInfo.path).catch(console.error)
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition-colors"
                  title={t.detailsModal.openTerminalTooltip}
                >
                  <Terminal size={12} className="text-cyan-400" />
                  <span>{t.common.terminal}</span>
                </button>
                {!itemInfo.isDir && (
                  <button
                    type="button"
                    onClick={() =>
                      apiOpenItem(itemInfo.path).catch(console.error)
                    }
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition-colors"
                    title={t.detailsModal.openDefaultTooltip}
                  >
                    <ExternalLink size={12} className="text-accent-400" />
                    <span>{t.common.open}</span>
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-accent-600 hover:bg-accent-500 text-white font-medium text-xs shadow transition-colors ml-auto"
          >
            {t.common.ok}
          </button>
        </div>
      </div>
    </div>
  );
};
