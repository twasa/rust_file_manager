import React, { useState, useEffect } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  CopyCheck,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { apiOpenItem } from "../../src/api";
import { formatBytes } from "../../src/utils/formatters";
import { useTranslation } from "../../src/i18n";
import type { PreviewPluginProps } from "../../src/plugins/types";
import { hasValidPdfMagicHeader } from "./pdfValidation";

export const PdfPreviewComponent: React.FC<PreviewPluginProps> = ({
  entry,
  onNotify,
  contentUrl,
  contentLoading = false,
  contentError = null,
}) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fit, setFit] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);

  const assetUrl = contentUrl !== undefined ? contentUrl : convertFileSrc(entry.path);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setRotation(0);
    setFit(true);
    setZoom(1);
    setPdfUrl("");

    if (contentLoading) {
      setLoadError(false);
      setLoading(true);
      return;
    }

    if (contentError || !assetUrl) {
      setLoadError(true);
      setLoading(false);
      return;
    }

    setLoadError(false);
    setLoading(true);

    // Validate %PDF- magic header before rendering via Blob URL; never fall back to raw assetUrl in iframe
    fetch(assetUrl)
      .then((res) => {
        if (!res.ok) throw new Error("fetch asset failed");
        return res.arrayBuffer();
      })
      .then((buffer) => {
        if (!active) return;
        if (!hasValidPdfMagicHeader(buffer)) {
          throw new Error("invalid PDF header");
        }
        const pdfBlob = new Blob([buffer], { type: "application/pdf" });
        objectUrl = URL.createObjectURL(pdfBlob);
        setPdfUrl(`${objectUrl}#toolbar=0&navpanes=0&scrollbar=0&statusbar=0&messages=0`);
        setLoading(false);
      })
      .catch((_err) => {
        if (!active) return;
        setPdfUrl("");
        setLoadError(true);
        setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [entry.path, assetUrl, contentLoading, contentError]);

  const handleZoomIn = () => {
    setFit(false);
    setZoom((z) => Math.min(3, Math.round((z + 0.2) * 10) / 10));
  };

  const handleZoomOut = () => {
    setFit(false);
    setZoom((z) => Math.max(0.5, Math.round((z - 0.2) * 10) / 10));
  };

  const handleRotate = () => {
    setRotation((r) => (r + 90) % 360);
  };

  const handleReset = () => {
    setFit(true);
    setZoom(1);
    setRotation(0);
  };

  const handleOpenExternal = async () => {
    try {
      await apiOpenItem(entry.path);
      onNotify(t.plugins.pdf.openedExternal);
    } catch {
      onNotify(t.plugins.pdf.openFailed);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-950/80">
      {/* PDF 頂部控制列 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 bg-slate-900/60 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-1.5 text-slate-300">
          <FileText size={14} className="text-red-400" />
          <span className="font-mono text-red-400 font-semibold uppercase">PDF</span>
          <span className="text-slate-400">• {formatBytes(entry.size)}</span>
          {rotation > 0 && (
            <span className="text-[10px] px-1 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
              {rotation}°
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.pdf.zoomOut}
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
            title={t.plugins.pdf.zoomIn}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.pdf.rotate}
          >
            <RotateCw size={13} />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.pdf.resetView}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            onClick={handleOpenExternal}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
            title={t.plugins.pdf.openExternalTooltip}
          >
            <ExternalLink size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(entry.path);
              onNotify(t.plugins.pdf.copiedPath);
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white ml-0.5"
            title={t.plugins.pdf.copyPath}
          >
            <CopyCheck size={13} />
          </button>
        </div>
      </div>

      {/* PDF 檢視畫布 */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-2 min-h-0 bg-slate-950 relative">
        {loading && !pdfUrl ? (
          <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
            <div className="w-5 h-5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs">{t.plugins.pdf.loadingPdf}</span>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center text-center p-6 max-w-md bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 gap-3">
            <AlertCircle size={32} className="text-red-400" />
            <div className="text-sm font-semibold text-slate-200">
              {t.plugins.pdf.loadFailed}
            </div>
            <div className="text-xs text-slate-400 leading-relaxed">
              {t.plugins.pdf.loadFailedHint}
            </div>
            <button
              type="button"
              onClick={handleOpenExternal}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-500 text-white transition-colors shadow-sm"
            >
              <ExternalLink size={13} />
              {t.plugins.pdf.openExternal}
            </button>
          </div>
        ) : (
          <div
            className="w-full h-full transition-transform duration-150 ease-out flex items-center justify-center"
            style={{
              transform: fit ? "none" : `scale(${zoom})`,
              transformOrigin: "top center",
            }}
          >
            {pdfUrl && (
              <iframe
                key={`${entry.path}-${rotation}`}
                src={pdfUrl}
                title={entry.name}
                onError={() => setLoadError(true)}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  transform: rotation > 0 ? `rotate(${rotation}deg)` : "none",
                  transformOrigin: "center center",
                }}
                className="w-full h-full min-h-[400px] border-0 rounded bg-white shadow-2xl"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
