import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Hash,
  Loader2,
  RotateCw,
  X,
  XCircle,
} from "lucide-react";
import type { ChecksumAlgorithm } from "../types";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import { formatBytes } from "../utils/formatters";
import {
  evaluateChecksumComparison,
  isCachedChecksumValid,
  makeChecksumTaskKey,
  normalizeChecksumCacheKey,
} from "../utils/checksumUtils";
import { classifyArchivePasswordError } from "../../plugins/archive-images/archiveImageUtils";

interface ChecksumSectionProps {
  filePath: string;
  fileSize?: number;
  modifiedMs?: number;
  password?: string;
  isVirtualArchiveFile?: boolean;
  compact?: boolean;
  onNotify: (msg: string) => void;
  onArchivePasswordError?: (msg: string) => void;
}

const ALGO_META: Record<
  ChecksumAlgorithm,
  { label: string; colorClass: string; btnActiveClass: string }
> = {
  sha256: {
    label: "SHA-256",
    colorClass: "text-emerald-400",
    btnActiveClass:
      "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300",
  },
  md5: {
    label: "MD5",
    colorClass: "text-accent-400",
    btnActiveClass:
      "bg-accent-500/15 hover:bg-accent-500/25 border-accent-500/35 text-accent-300",
  },
};

export const ChecksumSection: React.FC<ChecksumSectionProps> = ({
  filePath,
  fileSize,
  modifiedMs,
  password,
  isVirtualArchiveFile = false,
  compact = false,
  onNotify,
  onArchivePasswordError,
}) => {
  const { t, format } = useTranslation();
  const cacheKey = normalizeChecksumCacheKey(filePath);
  const sha256TaskKey = makeChecksumTaskKey(filePath, "sha256");
  const md5TaskKey = makeChecksumTaskKey(filePath, "md5");

  const rawCached = useAppStore((s) => s.checksumCache[cacheKey]);
  const sha256Task = useAppStore((s) => s.activeChecksumTasks[sha256TaskKey]);
  const md5Task = useAppStore((s) => s.activeChecksumTasks[md5TaskKey]);
  const computeFileChecksum = useAppStore((s) => s.computeFileChecksum);
  const cancelFileChecksum = useAppStore((s) => s.cancelFileChecksum);

  const [copiedAlgo, setCopiedAlgo] = useState<ChecksumAlgorithm | null>(null);
  const [verifyInput, setVerifyInput] = useState("");

  useEffect(() => {
    setCopiedAlgo(null);
  }, [filePath]);

  const validCache = useMemo(
    () =>
      isCachedChecksumValid(rawCached, fileSize, modifiedMs)
        ? rawCached
        : undefined,
    [rawCached, fileSize, modifiedMs]
  );

  const verifyStatus = useMemo(
    () => evaluateChecksumComparison(verifyInput, validCache),
    [verifyInput, validCache]
  );

  const handleCompute = useCallback(
    async (algorithm: ChecksumAlgorithm) => {
      try {
        await computeFileChecksum(filePath, algorithm, password);
      } catch (err) {
        const msg = String(err);
        if (
          isVirtualArchiveFile &&
          onArchivePasswordError &&
          classifyArchivePasswordError(msg)
        ) {
          onArchivePasswordError(msg);
        } else {
          onNotify(format(t.toasts.checksumFailed, { error: msg }));
        }
      }
    },
    [
      computeFileChecksum,
      filePath,
      password,
      isVirtualArchiveFile,
      onArchivePasswordError,
      onNotify,
      format,
      t.toasts.checksumFailed,
    ]
  );

  const handleCopy = useCallback(
    (digest: string, algorithm: ChecksumAlgorithm) => {
      navigator.clipboard.writeText(digest).catch(() => {});
      setCopiedAlgo(algorithm);
      setTimeout(() => {
        setCopiedAlgo((prev) => (prev === algorithm ? null : prev));
      }, 1800);
    },
    []
  );

  const algorithms: ChecksumAlgorithm[] = ["sha256", "md5"];
  const taskMap = { sha256: sha256Task, md5: md5Task };
  const activeTasks = [sha256Task, md5Task].filter(
    (task): task is NonNullable<typeof task> => Boolean(task)
  );

  const verifyBorderClass =
    verifyStatus.kind === "match"
      ? "border-emerald-500/60 focus-within:border-emerald-400"
      : verifyStatus.kind === "mismatch"
      ? "border-rose-500/60 focus-within:border-rose-400"
      : verifyStatus.kind === "invalid" || verifyStatus.kind === "missing"
      ? "border-amber-500/50 focus-within:border-amber-400"
      : "border-slate-700/80 focus-within:border-slate-500";

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2.5"}>
      {/* 兩顆獨立計算按鈕：按哪個算哪個 */}
      <div className="grid grid-cols-2 gap-1.5">
        {algorithms.map((algo) => {
          const meta = ALGO_META[algo];
          const task = taskMap[algo];
          const digestInfo = validCache?.[algo];
          const isRunning = Boolean(task);
          return (
            <button
              key={algo}
              type="button"
              disabled={isRunning}
              onClick={() => handleCompute(algo)}
              className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border text-[11px] font-medium transition-colors disabled:opacity-75 ${
                meta.btnActiveClass
              }`}
            >
              {isRunning ? (
                <Loader2 size={12} className="animate-spin shrink-0" />
              ) : digestInfo ? (
                <Check size={12} className="shrink-0" />
              ) : (
                <Hash size={12} className="shrink-0" />
              )}
              <span>
                {isRunning
                  ? `${meta.label} ${Math.round(task?.percent ?? 0)}%`
                  : algo === "sha256"
                  ? t.preview.computeSha256Btn
                  : t.preview.computeMd5Btn}
              </span>
            </button>
          );
        })}
      </div>

      {/* 進行中進度條 + 取消按鈕 */}
      {activeTasks.map((task) => {
        const meta = ALGO_META[task.algorithm];
        const pct = Math.min(100, Math.max(0, Math.round(task.percent)));
        return (
          <div
            key={task.taskId}
            className="p-2 rounded bg-slate-950/90 border border-slate-800 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className={`font-medium ${meta.colorClass}`}>
                {format(t.preview.computingAlgo, { algo: meta.label })}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-slate-400 font-mono">
                  {pct}%
                  {task.totalBytes > 0
                    ? ` · ${formatBytes(task.processedBytes)} / ${formatBytes(
                        task.totalBytes
                      )}`
                    : ""}
                </span>
                <button
                  type="button"
                  onClick={() => cancelFileChecksum(filePath, task.algorithm)}
                  className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[10px]"
                >
                  {t.preview.cancelHashBtn}
                </button>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-100 ${
                  task.algorithm === "sha256" ? "bg-emerald-400" : "bg-accent-400"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}

      {/* 已算出的雜湊結果卡片（支援一鍵複製與重算） */}
      {algorithms.map((algo) => {
        const digestInfo = validCache?.[algo];
        if (!digestInfo) return null;
        const meta = ALGO_META[algo];
        const isMatched =
          verifyStatus.kind === "match" && verifyStatus.algorithm === algo;
        const isMismatched =
          verifyStatus.kind === "mismatch" && verifyStatus.algorithm === algo;
        const cardBorder = isMatched
          ? "border-emerald-500/60"
          : isMismatched
          ? "border-rose-500/60"
          : "border-slate-800";

        return (
          <div
            key={algo}
            className={`${
              compact ? "p-2" : "p-2.5"
            } rounded bg-slate-950/80 border ${cardBorder} space-y-1`}
          >
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <div className="flex items-center gap-1.5">
                <span className={`font-semibold ${meta.colorClass}`}>
                  {meta.label}
                </span>
                <span className="text-slate-500 text-[10px]">
                  {digestInfo.elapsedMs} ms
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCompute(algo)}
                  disabled={Boolean(taskMap[algo])}
                  title={format(t.preview.recalculateHashTooltip, {
                    algo: meta.label,
                  })}
                  className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                >
                  <RotateCw size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(digestInfo.digest, algo)}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300 hover:text-white"
                >
                  {copiedAlgo === algo ? (
                    <>
                      <Check size={10} className="text-emerald-400" />
                      <span className="text-emerald-400">{t.common.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy size={10} />
                      <span>{t.common.copy}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <div
              className={`font-mono ${
                compact ? "text-[10px]" : "text-[11px]"
              } text-slate-200 break-all select-text leading-relaxed`}
            >
              {digestInfo.digest}
            </div>
          </div>
        );
      })}

      {/* 常駐單行目標雜湊驗證輸入框 */}
      <div className="space-y-1">
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded bg-slate-950/80 border transition-colors ${verifyBorderClass}`}
        >
          <input
            type="text"
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder={t.preview.verifyHashPlaceholder}
            spellCheck={false}
            className="w-full bg-transparent text-[10.5px] font-mono text-slate-200 placeholder:font-sans placeholder:text-slate-500 focus:outline-none"
          />
          {verifyInput && (
            <button
              type="button"
              onClick={() => setVerifyInput("")}
              title={t.preview.verifyHashClearTooltip}
              className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 shrink-0"
            >
              <X size={11} />
            </button>
          )}
        </div>

        {verifyStatus.kind === "match" && (
          <div className="flex items-center gap-1 text-[10.5px] text-emerald-400">
            <CheckCircle2 size={12} className="shrink-0" />
            <span>
              {format(t.preview.verifyHashMatch, {
                algo: ALGO_META[verifyStatus.algorithm].label,
              })}
            </span>
          </div>
        )}
        {verifyStatus.kind === "mismatch" && (
          <div className="flex items-center gap-1 text-[10.5px] text-rose-400">
            <XCircle size={12} className="shrink-0" />
            <span>
              {format(t.preview.verifyHashMismatch, {
                algo: ALGO_META[verifyStatus.algorithm].label,
              })}
            </span>
          </div>
        )}
        {verifyStatus.kind === "missing" && (
          <div className="flex items-center justify-between gap-2 text-[10.5px] text-amber-300">
            <span className="flex items-center gap-1">
              <AlertCircle size={12} className="shrink-0" />
              {format(t.preview.verifyHashMissing, {
                algo: ALGO_META[verifyStatus.algorithm].label,
              })}
            </span>
            <button
              type="button"
              disabled={Boolean(taskMap[verifyStatus.algorithm])}
              onClick={() => handleCompute(verifyStatus.algorithm)}
              className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-[10px] shrink-0 disabled:opacity-50"
            >
              {format(t.preview.verifyHashComputeNow, {
                algo: ALGO_META[verifyStatus.algorithm].label,
              })}
            </button>
          </div>
        )}
        {verifyStatus.kind === "invalid" && (
          <div className="flex items-center gap-1 text-[10.5px] text-amber-400">
            <AlertCircle size={12} className="shrink-0" />
            <span>{t.preview.verifyHashInvalid}</span>
          </div>
        )}
      </div>
    </div>
  );
};
