import React from "react";
import { CopyCheck, ArrowDownCircle } from "lucide-react";
import { useTranslation } from "../../i18n";
import { formatBytes } from "../../utils/formatters";
import {
  CODE_PREVIEW_EXTENSIONS,
  PLAIN_TEXT_NO_HIGHLIGHT_EXTENSIONS,
  isBuiltinCodeOrTextEntry,
} from "../../utils/previewPolicy";
import type { PreviewPlugin, PreviewPluginProps } from "../types";

const MAX_HIGHLIGHT_LINES = 2000;
const MAX_HIGHLIGHT_LINE_LENGTH = 1000;

/**
 * 簡易程式碼關鍵字語法上色（對純文字、超長單行或超大行數自動略過以保持 60fps 流暢度）
 */
function highlightCodeLine(
  line: string,
  allowHighlight: boolean
): React.ReactNode {
  if (!allowHighlight || line.length > MAX_HIGHLIGHT_LINE_LENGTH) {
    return <span>{line}</span>;
  }

  // 若為註解行
  const trimmed = line.trim();
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*")
  ) {
    return <span className="text-slate-500 italic">{line}</span>;
  }

  // 關鍵字高亮規則
  const keywords =
    /\b(fn|pub|struct|enum|impl|let|mut|const|return|if|else|match|for|while|loop|use|mod|crate|async|await|type|import|export|from|default|class|function|interface|extends|implements|public|private|protected|static|readonly|true|false|null|undefined|None|Some|Ok|Err)\b/g;

  const parts = line.split(keywords);
  return (
    <span>
      {parts.map((part, idx) => {
        if (part.match(keywords)) {
          return (
            <span key={idx} className="text-purple-400 font-medium">
              {part}
            </span>
          );
        }
        // 字串標記
        if (
          (part.startsWith('"') && part.endsWith('"')) ||
          (part.startsWith("'") && part.endsWith("'")) ||
          (part.startsWith("`") && part.endsWith("`"))
        ) {
          return (
            <span key={idx} className="text-emerald-400">
              {part}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}

export const CodePreviewComponent: React.FC<PreviewPluginProps> = ({
  entry,
  previewData,
  onNotify,
  onLoadMore,
  isLoadingMore,
  hasMore,
}) => {
  const { t, format } = useTranslation();
  const content = previewData?.textPreview || "";
  const lines = content ? content.split("\n") : [];
  const ext = (entry.extension || "").toLowerCase();
  const allowHighlight =
    !PLAIN_TEXT_NO_HIGHLIGHT_EXTENSIONS.has(ext) &&
    lines.length <= MAX_HIGHLIGHT_LINES;
  const loadedBytes = previewData?.loadedBytes ?? 0;
  const totalSize = previewData?.size ?? entry.size;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-950/70 text-xs">
      {/* 頂部程式碼狀態列 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 bg-slate-900/60 shrink-0 select-none gap-2">
        <div className="flex items-center gap-1.5 text-slate-400 min-w-0 flex-wrap">
          <span className="font-mono text-cyan-400 font-semibold uppercase">
            {ext || "TEXT"}
          </span>
          <span>• {format(t.plugins.code.linesCount, { count: lines.length })}</span>
          {hasMore && loadedBytes > 0 && totalSize > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono">
              {formatBytes(loadedBytes)} / {formatBytes(totalSize)}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(content);
            onNotify(t.plugins.code.copiedCode);
          }}
          className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white text-[11px] shrink-0"
          title={t.plugins.code.copyCode}
        >
          <CopyCheck size={12} />
          <span>{t.common.copy}</span>
        </button>
      </div>

      {/* 程式碼與行號區塊 */}
      <div className="flex-1 overflow-auto p-2 bg-slate-950 font-mono text-xs leading-relaxed select-text min-h-0">
        {lines.length === 0 ? (
          <div className="p-3 text-slate-500 italic">{t.plugins.code.emptyFile}</div>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-slate-900/40">
                  <td className="w-10 pr-3 text-right text-slate-600 select-none align-top font-mono text-[11px]">
                    {idx + 1}
                  </td>
                  <td className="text-slate-300 whitespace-pre break-all pl-2 border-l border-slate-800/60">
                    {highlightCodeLine(line, allowHighlight)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* 載入更多分段按鈕 */}
        {hasMore && onLoadMore && (
          <div className="pt-4 pb-2 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={onLoadMore}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-medium transition-colors"
            >
              <ArrowDownCircle size={14} className={isLoadingMore ? "animate-spin" : ""} />
              <span>
                {isLoadingMore
                  ? t.plugins.code.loadingMore
                  : t.plugins.code.loadMore}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const codePreviewPlugin: PreviewPlugin = {
  id: "builtin.code",
  name: "Code & Text Viewer",
  description: "Line-numbered viewer for source code, configs, and logs with one-click copy and chunk loading",
  version: "1.1.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: CODE_PREVIEW_EXTENSIONS.map((ext) => `.${ext}`),
  supports: (entry) => isBuiltinCodeOrTextEntry(entry),
  component: CodePreviewComponent,
};
