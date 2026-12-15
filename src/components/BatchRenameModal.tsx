import React, { useEffect, useState } from "react";
import {
  Wand2,
  X,
  Check,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import {
  apiExecuteBatchRename,
  apiPreviewBatchRename,
} from "../api";
import type {
  BatchRenamePreviewItem,
  BatchRenameRule,
  FileEntry,
} from "../types";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";

interface BatchRenameModalProps {
  visible: boolean;
  entries: FileEntry[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const DEFAULT_RULE: BatchRenameRule = {
  findText: "",
  replaceText: "",
  useRegex: false,
  caseSensitive: false,
  prefix: "",
  suffix: "",
  caseTransform: "none",
  sequenceEnabled: false,
  sequenceStart: 1,
  sequenceStep: 1,
  sequencePadding: 3,
  sequencePosition: "suffix",
  extensionOverride: "",
};

export const BatchRenameModal: React.FC<BatchRenameModalProps> = ({
  visible,
  entries,
  onClose,
  onSuccess,
}) => {
  const { t, format } = useTranslation();
  const [rule, setRule] = useState<BatchRenameRule>(DEFAULT_RULE);
  const [previews, setPreviews] = useState<BatchRenamePreviewItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const setLastUndoRenamePairs = useAppStore((s) => s.setLastUndoRenamePairs);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  useEffect(() => {
    if (!visible || entries.length === 0) return;
    let cancelled = false;
    const paths = entries.map((e) => e.path);

    apiPreviewBatchRename(paths, rule)
      .then((res) => {
        if (!cancelled) {
          setPreviews(res);
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, entries, rule]);

  if (!visible) return null;

  const changedCount = previews.filter((p) => p.changed).length;
  const conflictCount = previews.filter((p) => p.hasConflict).length;

  const handleApply = async () => {
    if (conflictCount > 0 || changedCount === 0) return;
    setIsExecuting(true);
    setErrorMsg(null);
    try {
      const paths = entries.map((e) => e.path);
      const res = await apiExecuteBatchRename(paths, rule);
      if (res.errors.length > 0) {
        setErrorMsg(res.errors.join("; "));
      } else {
        setLastUndoRenamePairs(res.undoPairs);
        triggerRefresh();
        onSuccess(
          format(t.toasts.batchRenameSuccess, { count: res.successCount })
        );
        onClose();
      }
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400">
              <Wand2 size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {t.batchRename.title}
              </h2>
              <p className="text-xs text-slate-400">
                {format(t.batchRename.subtitle, { count: entries.length })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRule(DEFAULT_RULE)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
            >
              <RotateCcw size={13} />
              <span>{t.batchRename.resetRules}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Rule Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-900/90 border-b border-slate-800 text-xs">
          {/* Column 1: Find & Replace */}
          <div className="space-y-2.5 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
            <div className="font-medium text-slate-200 flex items-center justify-between">
              <span>{t.batchRename.section1Title}</span>
              <div className="flex items-center gap-2 text-[11px]">
                <label className="flex items-center gap-1 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={rule.useRegex}
                    onChange={(e) =>
                      setRule({ ...rule, useRegex: e.target.checked })
                    }
                    className="rounded border-slate-600"
                  />
                  <span>Regex</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={rule.caseSensitive}
                    onChange={(e) =>
                      setRule({ ...rule, caseSensitive: e.target.checked })
                    }
                    className="rounded border-slate-600"
                  />
                  <span>{t.batchRename.caseSensitive}</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {t.batchRename.findLabel}
              </label>
              <input
                type="text"
                data-testid="batch-rename-find"
                value={rule.findText}
                onChange={(e) => setRule({ ...rule, findText: e.target.value })}
                placeholder={
                  rule.useRegex
                    ? t.batchRename.findPlaceholderRegex
                    : t.batchRename.findPlaceholderText
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {t.batchRename.replaceLabel}
              </label>
              <input
                type="text"
                data-testid="batch-rename-replace"
                value={rule.replaceText}
                onChange={(e) =>
                  setRule({ ...rule, replaceText: e.target.value })
                }
                placeholder={t.batchRename.replacePlaceholder}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Column 2: Prefix, Suffix, Case & Extension */}
          <div className="space-y-2.5 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
            <div className="font-medium text-slate-200">
              {t.batchRename.section2Title}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.prefixLabel}
                </label>
                <input
                  type="text"
                  value={rule.prefix}
                  onChange={(e) => setRule({ ...rule, prefix: e.target.value })}
                  placeholder={t.batchRename.prefixPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.suffixLabel}
                </label>
                <input
                  type="text"
                  value={rule.suffix}
                  onChange={(e) => setRule({ ...rule, suffix: e.target.value })}
                  placeholder={t.batchRename.suffixPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.caseTransformLabel}
                </label>
                <select
                  value={rule.caseTransform}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      caseTransform: e.target
                        .value as BatchRenameRule["caseTransform"],
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
                >
                  <option value="none">{t.batchRename.caseNone}</option>
                  <option value="lower">{t.batchRename.caseLower}</option>
                  <option value="upper">{t.batchRename.caseUpper}</option>
                  <option value="title">{t.batchRename.caseTitle}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.extOverrideLabel}
                </label>
                <input
                  type="text"
                  value={rule.extensionOverride}
                  onChange={(e) =>
                    setRule({ ...rule, extensionOverride: e.target.value })
                  }
                  placeholder={t.batchRename.extOverridePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white focus:border-accent-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Column 3: Sequence Numbering */}
          <div className="space-y-2.5 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
            <div className="flex items-center justify-between font-medium text-slate-200">
              <span>{t.batchRename.section3Title}</span>
              <label className="flex items-center gap-1.5 cursor-pointer text-purple-300">
                <input
                  type="checkbox"
                  checked={rule.sequenceEnabled}
                  onChange={(e) =>
                    setRule({ ...rule, sequenceEnabled: e.target.checked })
                  }
                  className="rounded border-slate-600"
                />
                <span>{t.batchRename.enableSequence}</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.startNumber}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!rule.sequenceEnabled}
                  value={rule.sequenceStart}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      sequenceStart: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white disabled:opacity-40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.step}
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!rule.sequenceEnabled}
                  value={rule.sequenceStep}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      sequenceStep: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white disabled:opacity-40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {t.batchRename.padding}
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!rule.sequenceEnabled}
                  value={rule.sequencePadding}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      sequencePadding: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white disabled:opacity-40"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {t.batchRename.positionLabel}
              </label>
              <select
                disabled={!rule.sequenceEnabled}
                value={rule.sequencePosition}
                onChange={(e) =>
                  setRule({
                    ...rule,
                    sequencePosition: e.target
                      .value as BatchRenameRule["sequencePosition"],
                  })
                }
                className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white disabled:opacity-40"
              >
                <option value="suffix">{t.batchRename.posSuffix}</option>
                <option value="prefix">{t.batchRename.posPrefix}</option>
                <option value="replace_name">{t.batchRename.posReplace}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Quick Presets Bar */}
        <div className="px-4 py-2 bg-slate-950/40 border-b border-slate-800 flex items-center gap-2 text-xs overflow-x-auto">
          <span className="text-slate-400 flex items-center gap-1 shrink-0">
            <Sparkles size={13} className="text-amber-400" />
            {t.batchRename.presetsLabel}
          </span>
          <button
            type="button"
            onClick={() =>
              setRule({
                ...DEFAULT_RULE,
                prefix: "{date}_",
                sequenceEnabled: true,
                sequencePadding: 3,
                sequencePosition: "suffix",
              })
            }
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
          >
            {t.batchRename.presetDateSeq}
          </button>
          <button
            type="button"
            onClick={() =>
              setRule({
                ...DEFAULT_RULE,
                findText: "\\s+",
                replaceText: "_",
                useRegex: true,
              })
            }
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
          >
            {t.batchRename.presetSpaceToUnderscore}
          </button>
          <button
            type="button"
            onClick={() =>
              setRule({
                ...DEFAULT_RULE,
                caseTransform: "lower",
              })
            }
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
          >
            {t.batchRename.presetLowercase}
          </button>
        </div>

        {/* Live Preview Table */}
        <div className="flex-1 overflow-y-auto p-4">
          {errorMsg && (
            <div className="mb-3 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 px-3 w-12">#</th>
                <th className="py-2 px-3">{t.batchRename.colOriginal}</th>
                <th className="py-2 px-2 w-8"></th>
                <th className="py-2 px-3">{t.batchRename.colPreview}</th>
                <th className="py-2 px-3 w-40">{t.batchRename.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {previews.map((item, i) => (
                <tr
                  key={item.originalPath}
                  className={
                    item.hasConflict
                      ? "bg-rose-500/10"
                      : item.changed
                      ? "bg-emerald-500/5"
                      : ""
                  }
                >
                  <td className="py-2 px-3 text-slate-500 font-mono">
                    {i + 1}
                  </td>
                  <td className="py-2 px-3 text-slate-300 font-mono break-all">
                    {item.originalName}
                  </td>
                  <td className="py-2 px-2 text-slate-500">
                    <ArrowRight size={13} />
                  </td>
                  <td
                    className={`py-2 px-3 font-mono break-all ${
                      item.hasConflict
                        ? "text-rose-400 font-semibold"
                        : item.changed
                        ? "text-emerald-400 font-medium"
                        : "text-slate-500"
                    }`}
                  >
                    {item.newName}
                  </td>
                  <td className="py-2 px-3">
                    {item.hasConflict ? (
                      <span className="inline-flex items-center gap-1 text-rose-400">
                        <AlertTriangle size={13} />
                        {item.error || t.batchRename.statusConflict}
                      </span>
                    ) : item.changed ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Check size={13} />
                        {t.batchRename.statusReady}
                      </span>
                    ) : (
                      <span className="text-slate-500">
                        {t.batchRename.statusUnchanged}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/80 text-xs">
          <div className="flex items-center gap-4 text-slate-400">
            <span>
              {t.batchRename.totalItems}{" "}
              <strong className="text-white">{previews.length}</strong>
            </span>
            <span>
              {t.batchRename.pendingChanges}{" "}
              <strong className="text-emerald-400">{changedCount}</strong>
            </span>
            {conflictCount > 0 && (
              <span className="text-rose-400 font-medium">
                {format(t.batchRename.conflictsDetected, {
                  count: conflictCount,
                })}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              data-testid="batch-rename-apply"
              disabled={isExecuting || changedCount === 0 || conflictCount > 0}
              onClick={handleApply}
              className="flex items-center gap-1.5 px-5 py-1.5 rounded-lg bg-accent-600 hover:bg-accent-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium shadow-lg shadow-accent-600/20"
            >
              <Check size={15} />
              <span>
                {isExecuting
                  ? t.batchRename.executing
                  : format(t.batchRename.applyBtn, { count: changedCount })}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
