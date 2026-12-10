import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  List,
  CopyCheck,
  AlertCircle,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  FolderArchive,
} from "lucide-react";
import {
  apiListArchiveImages,
  apiReadArchiveImage,
  apiOpenItem,
} from "../../src/api";
import { formatBytes } from "../../src/utils/formatters";
import { useTranslation } from "../../src/i18n";
import type { PreviewPluginProps } from "../../src/plugins/types";
import type { ArchiveImageEntry } from "../../src/types";
import {
  putLruCache,
  stepImageIndex,
  toImageDataUrl,
} from "./archiveImageUtils";

const IMAGE_CACHE_CAPACITY = 16;

export const ArchiveImagePreviewComponent: React.FC<PreviewPluginProps> = ({
  entry,
  onNotify,
}) => {
  const { t, format } = useTranslation();
  const [images, setImages] = useState<ArchiveImageEntry[]>([]);
  const [archiveFormat, setArchiveFormat] = useState<string>("");
  const [totalEntries, setTotalEntries] = useState<number>(0);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [listError, setListError] = useState<string | null>(null);

  const [currentSrc, setCurrentSrc] = useState<string | null>(null);
  const [loadingImage, setLoadingImage] = useState<boolean>(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [fit, setFit] = useState<boolean>(true);
  const [showFilmstrip, setShowFilmstrip] = useState<boolean>(false);
  const [cacheVersion, setCacheVersion] = useState<number>(0);

  const imageCacheRef = useRef<Map<string, string>>(new Map());

  // Load archive image listing whenever the selected archive changes
  useEffect(() => {
    let cancelled = false;
    imageCacheRef.current.clear();
    setCacheVersion(0);
    setImages([]);
    setArchiveFormat("");
    setTotalEntries(0);
    setActiveIndex(0);
    setCurrentSrc(null);
    setImageError(null);
    setDimensions(null);
    setFit(true);
    setZoom(1);
    setListError(null);
    setLoadingList(true);

    apiListArchiveImages(entry.path)
      .then((res) => {
        if (cancelled) return;
        setImages(res.images);
        setArchiveFormat(res.format);
        setTotalEntries(res.totalEntries);
        setLoadingList(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setListError(String(err));
        setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
  }, [entry.path]);

  const activeImage = images[activeIndex] ?? null;

  // Lazy-load the currently selected image entry (with bounded in-memory LRU cache)
  useEffect(() => {
    if (!activeImage) {
      setCurrentSrc(null);
      setImageError(null);
      setLoadingImage(false);
      return;
    }

    const cached = imageCacheRef.current.get(activeImage.entryPath);
    if (cached) {
      setCurrentSrc(cached);
      setImageError(null);
      setLoadingImage(false);
      setDimensions(null);
      return;
    }

    let cancelled = false;
    setLoadingImage(true);
    setImageError(null);
    setCurrentSrc(null);
    setDimensions(null);

    apiReadArchiveImage(entry.path, activeImage.entryPath)
      .then((data) => {
        if (cancelled) return;
        const dataUrl = toImageDataUrl(data.mimeType, data.dataBase64);
        putLruCache(
          imageCacheRef.current,
          activeImage.entryPath,
          dataUrl,
          IMAGE_CACHE_CAPACITY
        );
        setCacheVersion((v) => v + 1);
        setCurrentSrc(dataUrl);
        setLoadingImage(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setImageError(String(err));
        setLoadingImage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [entry.path, activeImage]);

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    setActiveIndex((idx) => stepImageIndex(idx, -1, images.length));
  }, [images.length]);

  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    setActiveIndex((idx) => stepImageIndex(idx, 1, images.length));
  }, [images.length]);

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

  const handleOpenExternal = async () => {
    try {
      await apiOpenItem(entry.path);
      onNotify(t.plugins.archiveImages.openedExternal);
    } catch {
      onNotify(t.plugins.archiveImages.openFailed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (images.length <= 1) return;
    if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      handlePrev();
    } else if (e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      handleNext();
    }
  };

  if (loadingList) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-slate-400 text-xs bg-slate-950/70">
        <Loader2 size={18} className="animate-spin text-cyan-400" />
        <span>{t.plugins.archiveImages.loadingArchive}</span>
      </div>
    );
  }

  if (listError) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
        <div className="flex flex-col items-center text-center p-5 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-2.5">
          <AlertCircle size={28} className="text-amber-400" />
          <div className="text-xs font-semibold text-slate-200">
            {t.plugins.archiveImages.loadFailed}
          </div>
          <div className="text-[11px] text-slate-400 break-all leading-relaxed">
            {listError}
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

  if (images.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 bg-slate-950/70">
        <div className="flex flex-col items-center text-center p-5 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-2.5">
          <FolderArchive size={28} className="text-slate-500" />
          <div className="text-xs font-semibold text-slate-200">
            {t.plugins.archiveImages.emptyTitle}
          </div>
          <div className="text-[11px] text-slate-400 leading-relaxed">
            {format(t.plugins.archiveImages.emptyHint, { total: totalEntries })}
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
    <div
      className="flex flex-col h-full overflow-hidden bg-slate-950/70 outline-none"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-800/80 bg-slate-900/60 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 uppercase shrink-0">
            {archiveFormat || entry.extension || "ARC"}
          </span>
          <button
            type="button"
            onClick={handlePrev}
            disabled={images.length <= 1}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
            title={t.plugins.archiveImages.prevImage}
            aria-label={t.plugins.archiveImages.prevImage}
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-mono text-[11px] text-slate-200 shrink-0">
            {activeIndex + 1} / {images.length}
          </span>
          <button
            type="button"
            onClick={handleNext}
            disabled={images.length <= 1}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
            title={t.plugins.archiveImages.nextImage}
            aria-label={t.plugins.archiveImages.nextImage}
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.archiveImages.zoomOut}
            aria-label={t.plugins.archiveImages.zoomOut}
          >
            <ZoomOut size={13} />
          </button>
          <span className="font-mono text-[10px] text-slate-400 w-8 text-center">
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
            onClick={() => setShowFilmstrip((v) => !v)}
            className={`p-1 rounded ml-0.5 transition-colors ${
              showFilmstrip
                ? "bg-cyan-500/20 text-cyan-300"
                : "hover:bg-slate-800 text-slate-300 hover:text-white"
            }`}
            title={t.plugins.archiveImages.toggleFilmstrip}
            aria-label={t.plugins.archiveImages.toggleFilmstrip}
          >
            <List size={13} />
          </button>
          {activeImage && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(activeImage.entryPath);
                onNotify(t.plugins.archiveImages.copiedEntryPath);
              }}
              className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
              title={t.plugins.archiveImages.copyEntryPath}
              aria-label={t.plugins.archiveImages.copyEntryPath}
            >
              <CopyCheck size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Active entry metadata bar */}
      {activeImage && (
        <div className="flex items-center justify-between gap-2 px-3 py-1 border-b border-slate-800/60 bg-slate-950/60 text-[10px] text-slate-400 shrink-0">
          <span className="font-mono truncate text-slate-300" title={activeImage.entryPath}>
            {activeImage.entryPath}
          </span>
          <span className="shrink-0 font-mono">
            {dimensions ? `${dimensions.width}×${dimensions.height} • ` : ""}
            {formatBytes(activeImage.size)}
          </span>
        </div>
      )}

      {/* Main image canvas */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-3 min-h-0 bg-slate-950/90 relative">
        {loadingImage ? (
          <div className="flex items-center gap-2 text-slate-400 text-xs">
            <Loader2 size={16} className="animate-spin text-cyan-400" />
            <span>{t.plugins.archiveImages.loadingImage}</span>
          </div>
        ) : imageError ? (
          <div className="flex flex-col items-center text-center p-5 max-w-sm bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-2">
            <AlertCircle size={24} className="text-amber-400" />
            <div className="text-xs font-semibold text-slate-200">
              {t.plugins.archiveImages.imageLoadFailed}
            </div>
            <div className="text-[11px] text-slate-400 break-all">
              {imageError}
            </div>
          </div>
        ) : currentSrc && activeImage ? (
          <div
            className="relative transition-transform duration-100 ease-out flex items-center justify-center"
            style={{
              transform: fit ? "none" : `scale(${zoom})`,
              transformOrigin: "center center",
            }}
          >
            <img
              src={currentSrc}
              alt={activeImage.name}
              onLoad={(e) => {
                const img = e.currentTarget;
                setDimensions({
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                });
              }}
              onError={() =>
                setImageError(t.plugins.archiveImages.imageLoadFailed)
              }
              className={
                fit
                  ? "max-w-full max-h-[55vh] object-contain rounded shadow-lg select-none pointer-events-none"
                  : "max-w-none rounded shadow-lg select-none pointer-events-none"
              }
            />
          </div>
        ) : null}
      </div>

      {/* Collapsible filmstrip / entry list */}
      {showFilmstrip && (
        <div
          className="border-t border-slate-800 bg-slate-900/80 max-h-44 overflow-y-auto shrink-0"
          data-cache-version={cacheVersion}
        >
          <div className="px-3 py-1.5 text-[10px] font-medium text-slate-400 border-b border-slate-800/70 flex items-center justify-between sticky top-0 bg-slate-900/95">
            <span>{t.plugins.archiveImages.filmstripTitle}</span>
            <span className="font-mono">
              {format(t.plugins.archiveImages.entriesCount, {
                count: images.length,
              })}
            </span>
          </div>
          <div className="divide-y divide-slate-800/50">
            {images.map((img, idx) => {
              const isSelected = idx === activeIndex;
              const cachedThumb = imageCacheRef.current.get(img.entryPath);
              return (
                <button
                  key={img.entryPath}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                    isSelected
                      ? "bg-cyan-500/15 text-cyan-200"
                      : "text-slate-300 hover:bg-slate-800/70"
                  }`}
                >
                  <div className="w-7 h-7 rounded bg-slate-950 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                    {cachedThumb ? (
                      <img
                        src={cachedThumb}
                        alt={img.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon size={13} className="text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{img.name}</div>
                    <div className="text-[10px] text-slate-500 truncate font-mono">
                      #{idx + 1} • {formatBytes(img.size)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
