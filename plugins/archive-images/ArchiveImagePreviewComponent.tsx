import React, { useState, useEffect } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CopyCheck,
  AlertCircle,
  ExternalLink,
  Loader2,
  FolderArchive,
  Maximize2,
} from "lucide-react";
import {
  apiListArchiveImages,
  apiReadArchiveImage,
  apiOpenItem,
} from "../../src/api";
import { ImageFullscreenModal } from "../../src/components/ImageFullscreenModal";
import { ArchivePasswordPrompt } from "../../src/components/ArchivePasswordPrompt";
import { useAppStore } from "../../src/store/useAppStore";
import { formatBytes } from "../../src/utils/formatters";
import { useTranslation } from "../../src/i18n";
import type {
  PreviewNavigationAction,
  PreviewPluginProps,
} from "../../src/plugins/types";
import {
  classifyArchivePasswordError,
  normalizeArchivePasswordKey,
  parseVirtualArchivePath,
  putLruCache,
  toImageDataUrl,
} from "./archiveImageUtils";

const IMAGE_CACHE_CAPACITY = 24;
const sharedArchiveImageCache = new Map<string, string>();

/**
 * Full-size image viewer for an image entry selected inside a virtual archive pane
 * (`<archive_path>::<inner_entry_path>`).
 */
const VirtualArchiveImageViewer: React.FC<{
  entryPath: string;
  archivePath: string;
  innerPath: string;
  name: string;
  extension: string;
  size: number;
  onNotify: (msg: string) => void;
  onNavigatePreview?: (action: PreviewNavigationAction) => void;
}> = ({
  entryPath,
  archivePath,
  innerPath,
  name,
  extension,
  size,
  onNotify,
  onNavigatePreview,
}) => {
  const { t } = useTranslation();
  const archivePasswords = useAppStore((s) => s.archivePasswords);
  const setArchivePassword = useAppStore((s) => s.setArchivePassword);
  const savedPassword =
    archivePasswords[normalizeArchivePasswordKey(archivePath)];

  const [src, setSrc] = useState<string | null>(() =>
    sharedArchiveImageCache.get(entryPath) ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => !sharedArchiveImageCache.has(entryPath)
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [fit, setFit] = useState<boolean>(true);
  const [fullscreen, setFullscreen] = useState<boolean>(false);

  useEffect(() => {
    setDimensions(null);
    setFit(true);
    setZoom(1);

    const cached = sharedArchiveImageCache.get(entryPath);
    if (cached) {
      setSrc(cached);
      setLoadError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setSrc(null);
    setLoadError(null);
    setLoading(true);

    (savedPassword
      ? apiReadArchiveImage(archivePath, innerPath, undefined, savedPassword)
      : apiReadArchiveImage(archivePath, innerPath)
    )
      .then((data) => {
        if (cancelled) return;
        const dataUrl = toImageDataUrl(data.mimeType, data.dataBase64);
        putLruCache(
          sharedArchiveImageCache,
          entryPath,
          dataUrl,
          IMAGE_CACHE_CAPACITY
        );
        setSrc(dataUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [entryPath, archivePath, innerPath, savedPassword]);

  const handleZoomIn = () => {
    setFit(false);
    setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100));
  };

  const handleZoomOut = () => {
    setFit(false);
    setZoom((z) => Math.max(0.25, Math.round((z - 0.25) * 100) / 100));
  };

  const handleReset = () => {
    setFit(true);
    setZoom(1);
  };

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-slate-950/70">
      {/* Image toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/80 bg-slate-900/60 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-1.5 text-slate-400 min-w-0 truncate">
          <span className="font-mono text-emerald-400 font-medium uppercase shrink-0">
            {extension || "IMG"}
          </span>
          {dimensions && (
            <span className="shrink-0">
              • {dimensions.width} × {dimensions.height} px
            </span>
          )}
          <span className="shrink-0">• {formatBytes(size)}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.archiveImages.zoomOut}
            aria-label={t.plugins.archiveImages.zoomOut}
          >
            <ZoomOut size={13} />
          </button>
          <span className="font-mono text-[10px] text-slate-400 w-9 text-center">
            {fit ? "Fit" : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.archiveImages.zoomIn}
            aria-label={t.plugins.archiveImages.zoomIn}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.archiveImages.fit}
            aria-label={t.plugins.archiveImages.fit}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            disabled={!src || loading || Boolean(loadError)}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30"
            title={t.plugins.image.fullscreen}
            aria-label={t.plugins.image.fullscreen}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(innerPath);
              onNotify(t.plugins.archiveImages.copiedEntryPath);
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white ml-0.5"
            title={t.plugins.archiveImages.copyEntryPath}
            aria-label={t.plugins.archiveImages.copyEntryPath}
          >
            <CopyCheck size={13} />
          </button>
        </div>
      </div>

      {/* Full-size image canvas */}
      <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-4 bg-slate-950/90 relative">
        {loading ? (
          <div className="flex items-center gap-2 text-slate-400 text-xs">
            <Loader2 size={16} className="animate-spin text-cyan-400" />
            <span>{t.plugins.archiveImages.loadingImage}</span>
          </div>
        ) : loadError ? (
          (() => {
            const pwErr = classifyArchivePasswordError(loadError);
            if (pwErr) {
              return (
                <ArchivePasswordPrompt
                  invalid={pwErr === "invalid"}
                  onUnlock={(pw) => setArchivePassword(archivePath, pw)}
                />
              );
            }
            return (
              <div className="flex flex-col items-center justify-center text-center p-6 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-2.5">
                <AlertCircle size={28} className="text-amber-400" />
                <div className="text-xs font-semibold text-slate-200">
                  {t.plugins.archiveImages.imageLoadFailed}
                </div>
                <div className="text-[11px] text-slate-400 break-all leading-relaxed">
                  {loadError}
                </div>
              </div>
            );
          })()
        ) : src ? (
          <div
            className="relative transition-transform duration-100 ease-out flex items-center justify-center"
            style={{
              transform: fit ? "none" : `scale(${zoom})`,
              transformOrigin: "center center",
            }}
          >
            <img
              src={src}
              alt={name}
              onDoubleClick={() => setFullscreen(true)}
              onLoad={(e) => {
                const img = e.currentTarget;
                setDimensions({
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                });
              }}
              onError={() =>
                setLoadError(t.plugins.archiveImages.imageLoadFailed)
              }
              className={
                fit
                  ? "max-w-full max-h-[65vh] object-contain rounded shadow-lg select-none cursor-zoom-in"
                  : "max-w-none rounded shadow-lg select-none cursor-zoom-in"
              }
            />
          </div>
        ) : null}
      </div>

      <ImageFullscreenModal
        visible={fullscreen}
        src={src}
        alt={name}
        size={size}
        dimensions={dimensions}
        loading={loading}
        error={loadError}
        onNavigate={onNavigatePreview}
        onClose={() => setFullscreen(false)}
      />
    </div>
  );
};

/**
 * Summary card shown in PreviewPanel when an archive container file itself is selected;
 * launches Dual-Pane browsing so the archive's file list opens in the other pane while
 * PreviewPanel remains dedicated to viewing selected images.
 */
const ArchiveContainerCard: React.FC<{
  archivePath: string;
  extension: string;
  onNotify: (msg: string) => void;
}> = ({ archivePath, extension, onNotify }) => {
  const { t, format } = useTranslation();
  const archivePasswords = useAppStore((s) => s.archivePasswords);
  const setArchivePassword = useAppStore((s) => s.setArchivePassword);
  const savedPassword =
    archivePasswords[normalizeArchivePasswordKey(archivePath)];

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [archiveFormat, setArchiveFormat] = useState<string>("");
  const [totalEntries, setTotalEntries] = useState<number>(0);
  const [imageCount, setImageCount] = useState<number>(0);

  // Automatically open the archive's file list in the Archive Pane when selected
  useEffect(() => {
    useAppStore.getState().openArchiveInspector(archivePath, { auto: true });
  }, [archivePath]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setArchiveFormat("");
    setTotalEntries(0);
    setImageCount(0);

    (savedPassword
      ? apiListArchiveImages(archivePath, savedPassword)
      : apiListArchiveImages(archivePath)
    )
      .then((res) => {
        if (cancelled) return;
        setArchiveFormat(res.format);
        setTotalEntries(res.totalEntries);
        setImageCount(res.images.length);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [archivePath, savedPassword]);

  const handleOpenExternal = async () => {
    try {
      await apiOpenItem(archivePath);
      onNotify(t.plugins.archiveImages.openedExternal);
    } catch {
      onNotify(t.plugins.archiveImages.openFailed);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-slate-400 text-xs bg-slate-950/70">
        <Loader2 size={18} className="animate-spin text-cyan-400" />
        <span>{t.plugins.archiveImages.loadingArchive}</span>
      </div>
    );
  }

  if (error) {
    const pwErr = classifyArchivePasswordError(error);
    if (pwErr) {
      return (
        <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
          <ArchivePasswordPrompt
            invalid={pwErr === "invalid"}
            onUnlock={(pw) => setArchivePassword(archivePath, pw)}
          />
        </div>
      );
    }
    return (
      <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
        <div className="flex flex-col items-center text-center p-5 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-2.5">
          <AlertCircle size={28} className="text-amber-400" />
          <div className="text-xs font-semibold text-slate-200">
            {t.plugins.archiveImages.loadFailed}
          </div>
          <div className="text-[11px] text-slate-400 break-all leading-relaxed">
            {error}
          </div>
          <button
            type="button"
            onClick={handleOpenExternal}
            className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            <ExternalLink size={13} />
            <span>{t.plugins.archiveImages.openExternal}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="w-full max-w-sm flex flex-col items-center text-center p-5 bg-slate-900/80 rounded-xl border border-slate-800 text-slate-200 gap-3">
        <div className="p-3 rounded-xl bg-amber-500/15 text-amber-300">
          <FolderArchive size={28} />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-center gap-1.5">
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 uppercase">
              {archiveFormat || extension || "ARC"}
            </span>
            <span className="text-xs font-semibold text-slate-100">
              {format(t.plugins.archiveImages.entriesCount, {
                count: imageCount,
              })}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {imageCount > 0
              ? format(t.plugins.archiveImages.archiveSummaryHint, {
                  total: totalEntries,
                  images: imageCount,
                })
              : format(t.plugins.archiveImages.emptyHint, {
                  total: totalEntries,
                })}
          </p>
        </div>

        <div className="w-full flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            onClick={handleOpenExternal}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            <ExternalLink size={12} />
            <span>{t.plugins.archiveImages.openExternal}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ArchiveImagePreviewComponent: React.FC<PreviewPluginProps> = ({
  entry,
  onNotify,
  onNavigatePreview,
}) => {
  const virtualParts = parseVirtualArchivePath(entry.path);
  if (virtualParts && virtualParts.innerPath) {
    return (
      <VirtualArchiveImageViewer
        entryPath={entry.path}
        archivePath={virtualParts.archivePath}
        innerPath={virtualParts.innerPath}
        name={entry.name}
        extension={entry.extension}
        size={entry.size}
        onNotify={onNotify}
        onNavigatePreview={onNavigatePreview}
      />
    );
  }

  return (
    <ArchiveContainerCard
      archivePath={entry.path}
      extension={entry.extension}
      onNotify={onNotify}
    />
  );
};
