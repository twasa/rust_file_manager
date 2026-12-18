import React, { useState, useEffect } from "react";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  FolderArchive,
} from "lucide-react";
import {
  apiListArchiveImages,
  apiOpenItem,
} from "../../src/api";
import { ArchivePasswordPrompt } from "../../src/components/ArchivePasswordPrompt";
import { useAppStore } from "../../src/store/useAppStore";
import { useTranslation } from "../../src/i18n";
import type { PreviewPluginProps } from "../../src/plugins/types";
import {
  classifyArchivePasswordError,
  normalizeArchivePasswordKey,
} from "./archiveImageUtils";

/**
 * Summary card shown in PreviewPanel when an archive container file itself is selected;
 * launches Dual-Pane browsing so the archive's file list opens in ArchivePane while
 * PreviewPanel renders any selected entry via the corresponding standard viewer plugin.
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
}) => {
  return (
    <ArchiveContainerCard
      archivePath={entry.path}
      extension={entry.extension}
      onNotify={onNotify}
    />
  );
};
