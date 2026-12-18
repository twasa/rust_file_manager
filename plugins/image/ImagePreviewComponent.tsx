import React, { useState, useEffect } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ZoomIn, ZoomOut, RotateCcw, CopyCheck, AlertCircle, ExternalLink, Maximize2, Loader2 } from "lucide-react";
import { apiOpenItem } from "../../src/api";
import { ImageFullscreenModal } from "../../src/components/ImageFullscreenModal";
import { formatBytes } from "../../src/utils/formatters";
import { useTranslation } from "../../src/i18n";
import type { PreviewPluginProps } from "../../src/plugins/types";

export const ImagePreviewComponent: React.FC<PreviewPluginProps> = ({
  entry,
  onNotify,
  onNavigatePreview,
  contentUrl,
  contentLoading = false,
  contentError = null,
}) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(true);
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    setLoadError(false);
    setDimensions(null);
  }, [entry.path]);

  const imgSrc = contentUrl !== undefined ? contentUrl : convertFileSrc(entry.path);
  const effectiveError = contentError || (loadError ? t.plugins.image.loadFailed : null);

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
    <div className="flex flex-col h-full overflow-hidden bg-slate-950/70">
      {/* 圖片輔助控制列 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 bg-slate-900/60 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-1.5 text-slate-400">
          <span className="font-mono text-emerald-400 font-medium uppercase">
            {entry.extension || "IMG"}
          </span>
          {dimensions && (
            <span>
              • {dimensions.width} × {dimensions.height} px
            </span>
          )}
          <span>• {formatBytes(entry.size)}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.image.zoomOut}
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
            title={t.plugins.image.zoomIn}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.image.fit}
            aria-label={t.plugins.image.fit}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            disabled={contentLoading || !imgSrc || Boolean(effectiveError)}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30"
            title={t.plugins.image.fullscreen}
            aria-label={t.plugins.image.fullscreen}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(entry.path);
              onNotify(t.plugins.image.copiedPath);
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white ml-1"
            title={t.plugins.image.copyPath}
          >
            <CopyCheck size={13} />
          </button>
        </div>
      </div>

      {/* 圖片預覽畫布 */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-4 min-h-0 bg-slate-950/90 relative">
        {contentLoading ? (
          <div className="flex items-center gap-2 text-slate-400 text-xs">
            <Loader2 size={16} className="animate-spin text-cyan-400" />
            <span>{t.plugins.archiveImages.loadingImage}</span>
          </div>
        ) : effectiveError ? (
          <div className="flex flex-col items-center justify-center text-center p-6 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-3">
            <AlertCircle size={32} className="text-amber-400" />
            <div className="text-sm font-semibold text-slate-200">
              {t.plugins.image.loadFailed}
            </div>
            <div className="text-xs text-slate-400 leading-relaxed break-all">
              {contentError || t.plugins.image.loadFailedHint}
            </div>
            {contentUrl === undefined && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiOpenItem(entry.path);
                    onNotify(t.plugins.image.openedExternal);
                  } catch {
                    onNotify(t.plugins.image.openFailed);
                  }
                }}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-sm"
              >
                <ExternalLink size={13} />
                {t.plugins.image.openExternal}
              </button>
            )}
          </div>
        ) : imgSrc ? (
          <div
            className="relative transition-transform duration-100 ease-out flex items-center justify-center"
            style={{
              transform: fit ? "none" : `scale(${zoom})`,
              transformOrigin: "center center",
            }}
          >
            <img
              src={imgSrc}
              alt={entry.name}
              onDoubleClick={() => setFullscreen(true)}
              onLoad={(e) => {
                const img = e.currentTarget;
                setDimensions({
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                });
              }}
              onError={() => setLoadError(true)}
              className={
                fit
                  ? "max-w-full max-h-[60vh] object-contain rounded shadow-lg select-none cursor-zoom-in"
                  : "max-w-none rounded shadow-lg select-none cursor-zoom-in"
              }
            />
          </div>
        ) : null}
      </div>

      <ImageFullscreenModal
        visible={fullscreen}
        src={contentLoading || effectiveError ? null : imgSrc}
        alt={entry.name}
        size={entry.size}
        dimensions={dimensions}
        loading={contentLoading}
        error={effectiveError}
        onNavigate={onNavigatePreview}
        onClose={() => setFullscreen(false)}
      />
    </div>
  );
};
