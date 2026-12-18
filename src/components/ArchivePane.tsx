import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  FolderArchive,
  Loader2,
  Search,
  X,
  AlertCircle,
} from "lucide-react";
import { apiOpenItem, apiReadDirectory } from "../api";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import { formatBytes } from "../utils/formatters";
import {
  computeKeyboardNavigation,
  isKeyboardNavigationKey,
} from "../utils/keyboardNavigation";
import { FileEntryIcon } from "./FileEntryIcon";
import { ArchivePasswordPrompt } from "./ArchivePasswordPrompt";
import {
  classifyArchivePasswordError,
  normalizeArchivePasswordKey,
  parseVirtualArchivePath,
} from "../../plugins/archive-images/archiveImageUtils";
import type { FileEntry } from "../types";

interface ArchivePaneProps {
  onEntriesLoaded: (entries: FileEntry[]) => void;
}

function getArchiveDisplayName(archivePath: string): string {
  const cleaned = archivePath.replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = cleaned.split("/");
  return parts[parts.length - 1] || cleaned;
}

export const ArchivePane: React.FC<ArchivePaneProps> = ({ onEntriesLoaded }) => {
  const { t, format } = useTranslation();
  const archiveInspector = useAppStore((s) => s.archiveInspector);
  const archivePasswords = useAppStore((s) => s.archivePasswords);
  const setArchivePassword = useAppStore((s) => s.setArchivePassword);
  const navigateArchiveInspector = useAppStore((s) => s.navigateArchiveInspector);
  const selectArchiveEntry = useAppStore((s) => s.selectArchiveEntry);
  const closeArchiveInspector = useAppStore((s) => s.closeArchiveInspector);
  const fontSettings = useAppStore((s) => s.fontSettings);

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const currentPath = archiveInspector?.currentPath || "";
  const archivePath = archiveInspector?.archivePath || "";
  const selectedEntryPath = archiveInspector?.selectedEntryPath || null;
  const savedPassword = archivePath
    ? archivePasswords[normalizeArchivePasswordKey(archivePath)]
    : undefined;

  useEffect(() => {
    setFilterQuery("");
  }, [currentPath]);

  useEffect(() => {
    if (!currentPath) {
      setEntries([]);
      onEntriesLoaded([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiReadDirectory(currentPath, Boolean(savedPassword), savedPassword)
      .then((listing) => {
        if (cancelled) return;
        const sorted = [...listing.entries].sort((a, b) => {
          if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
          return a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          });
        });
        setEntries(sorted);
        onEntriesLoaded(sorted);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setEntries([]);
        onEntriesLoaded([]);
        setError(String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentPath, savedPassword, onEntriesLoaded]);

  useEffect(() => {
    return () => {
      onEntriesLoaded([]);
    };
  }, [onEntriesLoaded]);

  const filteredEntries = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [entries, filterQuery]);

  useEffect(() => {
    if (!selectedEntryPath || !listRef.current) return;
    const rows = listRef.current.querySelectorAll<HTMLElement>(
      "[data-archive-entry-path]"
    );
    for (const row of rows) {
      if (row.getAttribute("data-archive-entry-path") === selectedEntryPath) {
        if (typeof row.scrollIntoView === "function") {
          row.scrollIntoView({ block: "nearest" });
        }
        break;
      }
    }
  }, [selectedEntryPath]);

  const handleGoUp = useCallback(() => {
    if (!archiveInspector) return;
    const virtualParts = parseVirtualArchivePath(archiveInspector.currentPath);
    if (!virtualParts || !virtualParts.innerPath) {
      closeArchiveInspector();
      return;
    }
    const lastSlash = virtualParts.innerPath.lastIndexOf("/");
    const parentInner =
      lastSlash >= 0 ? virtualParts.innerPath.slice(0, lastSlash) : "";
    navigateArchiveInspector(`${virtualParts.archivePath}::${parentInner}`);
  }, [archiveInspector, closeArchiveInspector, navigateArchiveInspector]);

  const handleOpenArchiveFile = useCallback(
    (entry: FileEntry) => {
      const req =
        savedPassword !== undefined
          ? apiOpenItem(entry.path, savedPassword)
          : apiOpenItem(entry.path);
      req.catch((err) => {
        const msg = String(err);
        if (classifyArchivePasswordError(msg)) {
          setError(msg);
        }
      });
    },
    [savedPassword]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.tagName === "INPUT") {
      if (e.key === "Escape") {
        e.stopPropagation();
        setFilterQuery("");
        listRef.current?.focus();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeArchiveInspector();
      return;
    }

    if (e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      handleGoUp();
      return;
    }

    if (filteredEntries.length === 0) return;

    const currentIdx = selectedEntryPath
      ? filteredEntries.findIndex((item) => item.path === selectedEntryPath)
      : -1;

    if (
      isKeyboardNavigationKey(e.key) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      const rowHeight = Math.max(28, fontSettings.rowHeightPx || 34);
      const listHeight = listRef.current?.clientHeight || 0;
      const pageSize =
        listHeight > 0 ? Math.max(1, Math.floor(listHeight / rowHeight)) : 10;

      const navResult = computeKeyboardNavigation({
        key: e.key,
        isShift: false,
        entries: filteredEntries,
        currentSelectedPath: selectedEntryPath,
        viewMode: "details",
        pageSize,
      });

      if (navResult) {
        e.preventDefault();
        e.stopPropagation();
        selectArchiveEntry(navResult.nextPath);
        return;
      }
    }

    if (e.key === "Enter" && currentIdx >= 0) {
      const active = filteredEntries[currentIdx];
      e.preventDefault();
      e.stopPropagation();
      if (active.isDir) {
        navigateArchiveInspector(active.path);
      } else {
        handleOpenArchiveFile(active);
      }
    }
  };

  if (!archiveInspector) return null;

  const virtualParts = parseVirtualArchivePath(currentPath);
  const archiveName = getArchiveDisplayName(archivePath);
  const innerPath = virtualParts?.innerPath || "";

  return (
    <section
      data-testid="archive-pane"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="w-80 xl:w-96 shrink-0 flex flex-col h-full min-h-0 overflow-hidden border-r border-slate-800 bg-slate-950/90 focus:outline-none select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 bg-slate-900/95 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="archive-pane-up"
            onClick={(e) => {
              e.stopPropagation();
              handleGoUp();
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
            title={t.archivePane.upTooltip}
            aria-label={t.archivePane.upTooltip}
          >
            <ArrowUp size={14} />
          </button>
          <FolderArchive size={14} className="text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div
              className="text-xs font-semibold text-slate-100 truncate"
              title={archivePath}
            >
              {archiveName}
            </div>
            {innerPath && (
              <div
                className="text-[10px] text-slate-400 font-mono truncate"
                title={innerPath}
              >
                /{innerPath}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          data-testid="archive-pane-close"
          onClick={(e) => {
            e.stopPropagation();
            closeArchiveInspector();
          }}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
          title={t.archivePane.closeTooltip}
          aria-label={t.archivePane.closeTooltip}
        >
          <X size={14} />
        </button>
      </div>

      {/* Quick Filter */}
      <div className="px-2.5 py-1.5 bg-slate-900/60 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-950 border border-slate-800 focus-within:border-accent-500/60">
          <Search size={12} className="text-slate-500 shrink-0" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder={t.archivePane.filterPlaceholder}
            className="w-full bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              className="text-slate-500 hover:text-slate-200"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Entry List */}
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto min-h-0 py-1"
        style={{ fontSize: `${fontSettings.fontSizePx}px` }}
      >
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-slate-400 p-4">
            <Loader2 size={16} className="animate-spin text-cyan-400" />
            <span>{t.archivePane.loading}</span>
          </div>
        ) : error ? (
          (() => {
            const pwErr = classifyArchivePasswordError(error);
            if (pwErr && archivePath) {
              return (
                <div className="flex items-center justify-center p-2">
                  <ArchivePasswordPrompt
                    invalid={pwErr === "invalid"}
                    onUnlock={(pw) => setArchivePassword(archivePath, pw)}
                  />
                </div>
              );
            }
            return (
              <div className="m-3 p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-medium">
                  <AlertCircle size={14} />
                  <span>{t.archivePane.loadFailed}</span>
                </div>
                <div className="text-[11px] text-slate-400 break-all">{error}</div>
              </div>
            );
          })()
        ) : filteredEntries.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 p-4 text-center">
            {t.archivePane.empty}
          </div>
        ) : (
          filteredEntries.map((entry) => {
            const isSelected = selectedEntryPath === entry.path;
            return (
              <div
                key={entry.path}
                data-archive-entry-path={entry.path}
                role="button"
                tabIndex={-1}
                onClick={() => selectArchiveEntry(entry.path)}
                onDoubleClick={() => {
                  if (entry.isDir) {
                    navigateArchiveInspector(entry.path);
                  } else {
                    handleOpenArchiveFile(entry);
                  }
                }}
                style={{ minHeight: `${Math.max(28, fontSettings.rowHeightPx)}px` }}
                className={`flex items-center justify-between gap-2 px-2.5 py-1 cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-accent-600/30 text-white"
                    : "text-slate-300 hover:bg-slate-800/70"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <FileEntryIcon kind={entry.kind} size={15} />
                  <span className="truncate">{entry.name}</span>
                </div>
                {!entry.isDir && (
                  <span className="text-[11px] text-slate-400 font-mono shrink-0">
                    {formatBytes(entry.size)}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Status */}
      <div className="px-2.5 py-1 bg-slate-900/80 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between shrink-0">
        <span>
          {format(t.archivePane.itemsCount, { count: filteredEntries.length })}
        </span>
      </div>
    </section>
  );
};
