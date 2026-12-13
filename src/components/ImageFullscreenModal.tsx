import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ZoomIn, ZoomOut, RotateCcw, X, ChevronLeft, ChevronRight, Loader2, AlertCircle } from "lucide-react";
import { formatBytes } from "../utils/formatters";
import { useTranslation } from "../i18n";
import type { PreviewNavigationAction } from "../plugins/types";

export interface ImageFullscreenModalProps {
  visible: boolean;
  src: string | null;
  alt: string;
  size: number;
  dimensions: { width: number; height: number } | null;
  loading?: boolean;
  error?: string | null;
  onNavigate?: (action: PreviewNavigationAction) => void;
  onClose: () => void;
}

export const ImageFullscreenModal: React.FC<ImageFullscreenModalProps> = ({
  visible,
  src,
  alt,
  size,
  dimensions,
  loading = false,
  error = null,
  onNavigate,
  onClose,
}) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(true);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible) return;
    setFit(true);
    setZoom(1);
  }, [visible, src]);

  // Attach native non-passive wheel listener so preventDefault() stops
  // browser scrolling from firing simultaneously with zoom.
  useEffect(() => {
    if (!visible) return;
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setFit(false);
      setZoom((z) => {
        const next = e.deltaY < 0 ? z + 0.15 : z - 0.15;
        return Math.max(0.25, Math.min(5, Math.round(next * 100) / 100));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onNavigate?.(-1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onNavigate?.(1);
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onNavigate?.("first");
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onNavigate?.("last");
      } else if (e.key === "PageUp" || e.key === "PageDown" || e.key === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setFit(false);
        setZoom((z) => Math.min(5, Math.round((z + 0.25) * 100) / 100));
      } else if (e.key === "-") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setFit(false);
        setZoom((z) => Math.max(0.25, Math.round((z - 0.25) * 100) / 100));
      } else if (e.key === "0") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setFit(true);
        setZoom(1);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [visible, onClose, onNavigate]);

  if (!visible || typeof document === "undefined") return null;

  const handleZoomIn = () => {
    setFit(false);
    setZoom((z) => Math.min(5, Math.round((z + 0.25) * 100) / 100));
  };

  const handleZoomOut = () => {
    setFit(false);
    setZoom((z) => Math.max(0.25, Math.round((z - 0.25) * 100) / 100));
  };

  const handleReset = () => {
    setFit(true);
    setZoom(1);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      data-rfm-always-dark="true"
      className="fixed inset-0 z-50 bg-black flex flex-col select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top control bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-950 border-b border-slate-800 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0 text-slate-300">
          <span className="font-semibold text-white truncate" title={alt}>
            {alt}
          </span>
          {dimensions && (
            <span className="font-mono text-[11px] text-slate-400 shrink-0">
              • {dimensions.width} × {dimensions.height} px
            </span>
          )}
          <span className="font-mono text-[11px] text-slate-400 shrink-0">
            • {formatBytes(size)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate(-1)}
                className="p-1.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
                title={t.plugins.archiveImages.prevImage}
                aria-label={t.plugins.archiveImages.prevImage}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate(1)}
                className="p-1.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white mr-1"
                title={t.plugins.archiveImages.nextImage}
                aria-label={t.plugins.archiveImages.nextImage}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.image.zoomOut}
            aria-label={t.plugins.image.zoomOut}
          >
            <ZoomOut size={15} />
          </button>
          <span className="font-mono text-[11px] text-slate-300 w-12 text-center">
            {fit ? "Fit" : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.image.zoomIn}
            aria-label={t.plugins.image.zoomIn}
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.image.fit}
            aria-label={t.plugins.image.fit}
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-2 p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white"
            title={t.plugins.image.exitFullscreen}
            aria-label={t.plugins.image.exitFullscreen}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Fullscreen canvas */}
      <div
        ref={canvasRef}
        className={`flex-1 min-h-0 flex items-center justify-center p-4 bg-black ${
          fit ? "overflow-hidden" : "overflow-auto"
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 text-slate-300 text-xs">
            <Loader2 size={24} className="animate-spin text-cyan-400" />
            <span>{t.plugins.archiveImages.loadingImage}</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center text-center gap-2 p-5 max-w-md bg-slate-900 rounded-xl border border-slate-800 text-slate-300 text-xs">
            <AlertCircle size={24} className="text-amber-400" />
            <div className="break-all text-slate-400">{error}</div>
          </div>
        ) : src ? (
          <div
            className="transition-transform duration-100 ease-out flex items-center justify-center"
            style={{
              transform: fit ? "none" : `scale(${zoom})`,
              transformOrigin: "center center",
            }}
          >
            <img
              src={src}
              alt={alt}
              onDoubleClick={onClose}
              className={
                fit
                  ? "max-w-[96vw] max-h-[88vh] object-contain rounded shadow-2xl"
                  : "max-w-none rounded shadow-2xl"
              }
            />
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
};
