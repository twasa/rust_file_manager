import React, { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { AlertCircle, ExternalLink, Loader2 } from "lucide-react";
import { apiOpenItem } from "../api";
import { useTranslation } from "../i18n";
import { useAppStore } from "../store/useAppStore";
import { buildExternalPluginThemeTokens } from "../theme/applyTheme";
import { useResolvedTheme } from "../theme/useResolvedTheme";
import { formatBytes } from "../utils/formatters";
import type { ExternalPluginDescriptor } from "../types";
import type { PreviewPluginProps } from "./types";

export const EXTERNAL_PLUGIN_PROTOCOL = "rfm-plugin/v1";
export const EXTERNAL_PLUGIN_READY_TIMEOUT_MS = 10_000;

interface PluginIncomingMessage {
  protocol?: string;
  type?: string;
  sessionId?: string;
  message?: string;
}

interface ExternalPluginFrameProps extends PreviewPluginProps {
  descriptor: ExternalPluginDescriptor;
}

let sessionCounter = 0;
function nextSessionId(): string {
  sessionCounter += 1;
  return `rfm-sess-${Date.now()}-${sessionCounter}`;
}

export const ExternalPluginFrame: React.FC<ExternalPluginFrameProps> = ({
  descriptor,
  entry,
  onNotify,
  contentUrl,
  contentLoading = false,
  contentError = null,
}) => {
  const { t, format, effectiveLanguage } = useTranslation();
  const theme = useAppStore((s) => s.theme);
  const colorPreset = useAppStore((s) => s.colorPreset);
  const accentColor = useAppStore((s) => s.accentColor);
  const resolvedTheme = useResolvedTheme(theme);
  const themeTokens = buildExternalPluginThemeTokens(
    resolvedTheme,
    colorPreset,
    accentColor
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeReadyRef = useRef(false);
  const pendingBufferRef = useRef<ArrayBuffer | null>(null);
  const sessionIdRef = useRef<string>("");
  const themeRef = useRef(resolvedTheme);
  const themeTokensRef = useRef(themeTokens);
  const langRef = useRef(effectiveLanguage);
  themeRef.current = resolvedTheme;
  themeTokensRef.current = themeTokens;
  langRef.current = effectiveLanguage;

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const postRenderIfReady = () => {
    const win = iframeRef.current?.contentWindow;
    const buffer = pendingBufferRef.current;
    if (!win || !iframeReadyRef.current || !buffer) {
      return;
    }
    pendingBufferRef.current = null;
    try {
      win.postMessage(
        {
          protocol: EXTERNAL_PLUGIN_PROTOCOL,
          type: "render",
          sessionId: sessionIdRef.current,
          file: {
            name: entry.name,
            extension: (entry.extension || "").toLowerCase(),
            size: entry.size,
            modifiedMs: entry.modifiedMs,
          },
          buffer,
          theme: themeRef.current,
          themeTokens: themeTokensRef.current,
          language: langRef.current,
        },
        "*",
        [buffer]
      );
      setLoading(false);
    } catch {
      setErrorMsg(t.plugins.externalFrame.loadFailed);
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) {
        return;
      }
      const data = event.data as PluginIncomingMessage | null;
      if (!data || data.protocol !== EXTERNAL_PLUGIN_PROTOCOL) {
        return;
      }

      switch (data.type) {
        case "ready": {
          iframeReadyRef.current = true;
          postRenderIfReady();
          break;
        }
        case "notify": {
          if (typeof data.message === "string" && data.message.trim()) {
            onNotify(data.message.slice(0, 300));
          }
          break;
        }
        case "open-external": {
          apiOpenItem(entry.path).catch(() => {});
          break;
        }
        case "error": {
          if (
            !data.sessionId ||
            data.sessionId === sessionIdRef.current
          ) {
            const msg =
              typeof data.message === "string" && data.message.trim()
                ? data.message.slice(0, 400)
                : t.plugins.externalFrame.loadFailed;
            setErrorMsg(msg);
            setLoading(false);
          }
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [entry.path, onNotify, t]);

  // Sync theme / language changes to already-ready iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !iframeReadyRef.current) return;
    try {
      win.postMessage(
        {
          protocol: EXTERNAL_PLUGIN_PROTOCOL,
          type: "theme-change",
          theme: resolvedTheme,
          themeTokens,
          language: effectiveLanguage,
        },
        "*"
      );
    } catch {
      // Ignore postMessage failure if iframe is unloading
    }
  }, [resolvedTheme, colorPreset, accentColor, effectiveLanguage]);

  // Fetch file bytes for the active entry and send to iframe once ready
  useEffect(() => {
    let cancelled = false;
    const currentSession = nextSessionId();
    sessionIdRef.current = currentSession;
    pendingBufferRef.current = null;
    setErrorMsg(null);

    if (entry.size > descriptor.maxFileSizeBytes) {
      setLoading(false);
      setErrorMsg(
        format(t.plugins.externalFrame.fileTooLarge, {
          size: formatBytes(entry.size),
          limit: formatBytes(descriptor.maxFileSizeBytes),
        })
      );
      return;
    }

    if (contentError) {
      setLoading(false);
      setErrorMsg(contentError);
      return;
    }

    const assetUrl =
      contentUrl !== undefined ? contentUrl : convertFileSrc(entry.path);
    if (contentLoading || !assetUrl) {
      setLoading(true);
      return;
    }

    setLoading(true);

    const readyTimer = setTimeout(() => {
      if (!cancelled && !iframeReadyRef.current) {
        setErrorMsg(t.plugins.externalFrame.timeoutError);
        setLoading(false);
      }
    }, EXTERNAL_PLUGIN_READY_TIMEOUT_MS);

    fetch(assetUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.arrayBuffer();
      })
      .then((buffer) => {
        if (cancelled || sessionIdRef.current !== currentSession) return;
        pendingBufferRef.current = buffer;
        postRenderIfReady();
      })
      .catch(() => {
        if (cancelled || sessionIdRef.current !== currentSession) return;
        setErrorMsg(t.plugins.externalFrame.loadFailed);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(readyTimer);
      pendingBufferRef.current = null;
    };
  }, [
    entry.path,
    entry.size,
    descriptor.id,
    descriptor.maxFileSizeBytes,
    contentUrl,
    contentLoading,
    contentError,
  ]);

  if (errorMsg) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
        <AlertCircle size={28} className="text-amber-400" />
        <div className="text-xs text-slate-200 font-medium max-w-[280px] break-words">
          {errorMsg}
        </div>
        <button
          type="button"
          onClick={() => apiOpenItem(entry.path)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition-colors"
        >
          <ExternalLink size={13} />
          <span>{t.plugins.externalFrame.openWithDefault}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 relative flex flex-col min-h-0 overflow-hidden bg-slate-950/40">
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-slate-950/75 text-slate-300 text-xs">
          <Loader2 size={14} className="animate-spin text-cyan-400" />
          <span>{t.plugins.externalFrame.loading}</span>
        </div>
      )}
      <iframe
        ref={iframeRef}
        title={descriptor.name}
        src={descriptor.entryUrl}
        sandbox="allow-scripts"
        data-testid="external-plugin-iframe"
        data-plugin-id={descriptor.id}
        className="w-full h-full border-0 flex-1 bg-transparent"
      />
    </div>
  );
};
