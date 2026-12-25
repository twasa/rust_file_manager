import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  Eye,
  EyeOff,
  PanelLeft,
  PanelRight,
  Settings,
  Type,
  Wand2,
  Activity,
  RotateCcw,
  Terminal,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  FolderKanban,
  HardDrive,
  Sun,
  Moon,
} from "lucide-react";
import {
  apiCheckTransferConflicts,
  apiCompressToZip,
  apiCreateDirectory,
  apiCreateFile,
  apiEnqueueTransfer,
  apiExtractArchive,
  apiGetAppVersion,
  apiGetSystemLocations,
  apiGetSystemClipboardFiles,
  apiSetSystemClipboardFiles,
  apiListTransferJobs,
  apiLoadConfigFile,
  apiOpenItem,
  apiOpenTerminal,
  apiRevealInShell,
  apiShowNativeContextMenu,
  apiSupportsNativeContextMenu,
  apiSetLogFormat,
  apiSetLogLevel,
  apiSetQueueRetention,
  apiUndoBatchRename,
  apiWriteFrontendLog,
  isTauriRuntime,
} from "./api";
import {
  useAppStore,
  enableConfigAutoSave,
  flushAutoSave,
  saveSettingsToFile,
} from "./store/useAppStore";
import { applyThemeToDocument } from "./theme/applyTheme";
import { useSystemPrefersDark } from "./theme/useResolvedTheme";
import { keyboardEventToCombo } from "./utils/formatters";
import { isBrowserHotkeySuppressed } from "./utils/browserEvents";
import {
  areSystemLocationsEqual,
  DRIVES_POLL_INTERVAL_MS,
} from "./utils/systemLocations";
import { Sidebar } from "./components/Sidebar";
import { DriveBar } from "./components/DriveBar";
import { FilePane } from "./components/FilePane";
import { ArchivePane } from "./components/ArchivePane";
import { PreviewPanel } from "./components/PreviewPanel";
import "./plugins/builtin";
import { loadExternalPlugins } from "./plugins/externalHost";
import { QueueDrawer } from "./components/QueueDrawer";
import {
  ContextMenu,
  ContextMenuActionId,
  ContextMenuState,
} from "./components/ContextMenu";
import { useTranslation } from "./i18n";
import {
  isArchivePluginEnabled,
  isSupportedArchiveEntry,
  isVirtualArchivePath,
  normalizeArchivePasswordKey,
  parseVirtualArchivePath,
} from "../plugins/archive-images/archiveImageUtils";
import type { PreviewNavigationAction } from "./plugins/types";
import { BatchRenameModal } from "./components/BatchRenameModal";
import { SettingsModal } from "./components/SettingsModal";
import { ConflictDialogModal } from "./components/ConflictDialogModal";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { DetailsModal } from "./components/DetailsModal";
import { doesDirChangeAffectPanes } from "./utils/dirWatchMatch";
import type {
  FileEntry,
  PaneId,
  ShortcutActionId,
  SystemLocations,
  TransferJobSnapshot,
} from "./types";

export const App: React.FC = () => {
  const { t, format } = useTranslation();
  const i18nRef = useRef({ t, format });
  i18nRef.current = { t, format };

  const activePane = useAppStore((s) => s.activePane);
  const theme = useAppStore((s) => s.theme);
  const colorPreset = useAppStore((s) => s.colorPreset);
  const accentColor = useAppStore((s) => s.accentColor);
  const setTheme = useAppStore((s) => s.setTheme);
  const systemPrefersDark = useSystemPrefersDark();
  const resolvedTheme =
    theme === "system" ? (systemPrefersDark ? "dark" : "light") : theme;
  const panes = useAppStore((s) => s.panes);
  const archiveInspector = useAppStore((s) => s.archiveInspector);
  const selectArchiveEntry = useAppStore((s) => s.selectArchiveEntry);
  const showHiddenFiles = useAppStore((s) => s.showHiddenFiles);
  const setShowHiddenFiles = useAppStore((s) => s.setShowHiddenFiles);
  const showSidebar = useAppStore((s) => s.showSidebar);
  const setShowSidebar = useAppStore((s) => s.setShowSidebar);
  const showDriveBar = useAppStore((s) => s.showDriveBar);
  const setShowDriveBar = useAppStore((s) => s.setShowDriveBar);
  const showPreviewPanel = useAppStore((s) => s.showPreviewPanel);
  const setShowPreviewPanel = useAppStore((s) => s.setShowPreviewPanel);
  const showQueueDrawer = useAppStore((s) => s.showQueueDrawer);
  const setShowQueueDrawer = useAppStore((s) => s.setShowQueueDrawer);
  const conflictStrategy = useAppStore((s) => s.conflictStrategy);
  const confirmDelete = useAppStore((s) => s.confirmDelete);
  const pendingDeletePrompt = useAppStore((s) => s.pendingDeletePrompt);
  const setPendingDeletePrompt = useAppStore((s) => s.setPendingDeletePrompt);
  const queueRetention = useAppStore((s) => s.queueRetention);
  const logFormat = useAppStore((s) => s.logFormat);
  const logLevel = useAppStore((s) => s.logLevel);
  const setPendingConflictPrompt = useAppStore(
    (s) => s.setPendingConflictPrompt
  );
  const fontSettings = useAppStore((s) => s.fontSettings);
  const updateFontSettings = useAppStore((s) => s.updateFontSettings);
  const keybindings = useAppStore((s) => s.keybindings);
  const clipboard = useAppStore((s) => s.clipboard);
  const setClipboard = useAppStore((s) => s.setClipboard);
  const dragPayload = useAppStore((s) => s.dragPayload);
  const setDragPayload = useAppStore((s) => s.setDragPayload);
  const transferJobs = useAppStore((s) => s.transferJobs);
  const setTransferJobs = useAppStore((s) => s.setTransferJobs);
  const lastUndoRenamePairs = useAppStore((s) => s.lastUndoRenamePairs);
  const setLastUndoRenamePairs = useAppStore((s) => s.setLastUndoRenamePairs);

  const addTab = useAppStore((s) => s.addTab);
  const closeTab = useAppStore((s) => s.closeTab);
  const toggleTabLock = useAppStore((s) => s.toggleTabLock);
  const navigateTab = useAppStore((s) => s.navigateTab);
  const goBack = useAppStore((s) => s.goBack);
  const goForward = useAppStore((s) => s.goForward);
  const setTabSelection = useAppStore((s) => s.setTabSelection);
  const addBookmark = useAppStore((s) => s.addBookmark);
  const addBookmarks = useAppStore((s) => s.addBookmarks);
  const initDefaultPaths = useAppStore((s) => s.initDefaultPaths);
  const refreshVersion = useAppStore((s) => s.refreshVersion);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [systemLocations, setSystemLocations] =
    useState<SystemLocations | null>(null);
  const [appVersion, setAppVersion] = useState<string>("");
  const [refreshingDrives, setRefreshingDrives] = useState(false);
  const isFetchingLocationsRef = useRef(false);
  const [paneEntriesMap, setPaneEntriesMap] = useState<
    Record<PaneId, FileEntry[]>
  >({
    left: [],
    right: [],
  });
  const [archiveEntries, setArchiveEntries] = useState<FileEntry[]>([]);
  const [inlineRenameTargetPath, setInlineRenameTargetPath] = useState<
    string | null
  >(null);
  const [batchRenameModalOpen, setBatchRenameModalOpen] = useState(false);
  const [batchRenameTargets, setBatchRenameTargets] = useState<FileEntry[]>([]);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    "appearance" | "shortcuts" | "queue" | "config" | "logs"
  >("appearance");
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsModalTargets, setDetailsModalTargets] = useState<string[]>([]);
  const [detailsModalIsCurrentDir, setDetailsModalIsCurrentDir] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const openDetailsModal = useCallback((paths: string[], isCurrent = false) => {
    setDetailsModalTargets(paths);
    setDetailsModalIsCurrentDir(isCurrent);
    setDetailsModalOpen(true);
  }, []);

  const [supportsNativeMenu, setSupportsNativeMenu] = useState(false);

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    visible: false,
    x: 0,
    y: 0,
    pane: "left",
    targetEntry: null,
    selectedEntries: [],
    currentDirPath: "",
  });

  const leftSearchRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3600);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // 同步深色 / 淺色 / 系統主題與色系樣式至 <html> 根節點
  useEffect(() => {
    applyThemeToDocument(document.documentElement, {
      theme,
      colorPreset,
      accentColor,
      prefersDark: systemPrefersDark,
    });
  }, [theme, colorPreset, accentColor, systemPrefersDark]);

  // 將字形家族 (fontFamily) 與全域 UI 介面字體縮放 (uiFontSizePx) 同步套用至根節點 (<html> & <body>)
  useEffect(() => {
    const uiBase = fontSettings.uiFontSizePx || 14;
    // Tailwind 的 text-xs 為 0.75rem (當 root 16px 時為 12px)。
    // 將 root font-size 按比例縮放，讓所有側邊欄、分頁列、工具列、右鍵選單與對話視窗等比放大縮小！
    const rootScalePx = Math.round((uiBase / 14) * 16 * 10) / 10;
    document.documentElement.style.fontSize = `${rootScalePx}px`;
    document.documentElement.style.fontFamily = fontSettings.fontFamily;
    document.body.style.fontFamily = fontSettings.fontFamily;
  }, [fontSettings.fontFamily, fontSettings.uiFontSizePx]);

  const openNativeContextMenu = useCallback(
    async (paths: string[], dirPath: string) => {
      try {
        const res = await apiShowNativeContextMenu(paths, dirPath);
        if (res.invoked) {
          triggerRefresh();
        }
      } catch (err) {
        notify(String(err));
      }
    },
    [triggerRefresh, notify]
  );

  useEffect(() => {
    apiGetAppVersion()
      .then((ver) => {
        if (ver) setAppVersion(ver);
      })
      .catch(() => {});
    apiSupportsNativeContextMenu()
      .then((supported) => setSupportsNativeMenu(Boolean(supported)))
      .catch(() => setSupportsNativeMenu(false));
    loadExternalPlugins().catch(() => {});
  }, []);

  // 初次掛載時自動從磁碟載入 settings.json (若存在) 並啟動自動儲存同步
  useEffect(() => {
    apiLoadConfigFile()
      .then((rawJson) => {
        if (rawJson && rawJson.trim().length > 0) {
          useAppStore.getState().importConfigJson(rawJson);
        } else {
          // 若設定檔尚未建立（全新初次執行），強制出廠重置並存入全新 settings.json
          useAppStore.getState().resetToFactoryDefaults();
          saveSettingsToFile().catch(console.error);
        }
      })
      .catch((err) => {
        console.warn("Failed to load initial settings, falling back to factory defaults:", err);
        useAppStore.getState().resetToFactoryDefaults();
        saveSettingsToFile().catch(console.error);
      })
      .finally(() => {
        // 載入完成後啟動變更自動儲存至磁碟防抖機制
        enableConfigAutoSave();
      });
  }, []);

  // 視窗關閉或重整前立即刷新未完成之磁碟存檔
  useEffect(() => {
    const handleBeforeUnload = () => {
      flushAutoSave();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      flushAutoSave();
    };
  }, []);

  // 同步日誌格式與記錄等級設定並攔截前端全域未處理錯誤寫入後端結構化日誌檔
  useEffect(() => {
    apiSetLogFormat(logFormat).catch(console.error);
  }, [logFormat]);

  useEffect(() => {
    apiSetLogLevel(logLevel).catch(console.error);
  }, [logLevel]);

  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      apiWriteFrontendLog(
        "ERROR",
        "frontend::window",
        "uncaught_error",
        event.message || "Uncaught window error",
        {
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
        }
      ).catch(() => {});
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      apiWriteFrontendLog(
        "ERROR",
        "frontend::promise",
        "unhandled_rejection",
        String(event.reason || "Unhandled promise rejection")
      ).catch(() => {});
    };

    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  // 將佇列事件保留策略同步至 Rust 後端並套用過期/超量裁剪
  useEffect(() => {
    if (!queueRetention) return;
    apiSetQueueRetention(queueRetention)
      .then((jobs) => setTransferJobs(jobs))
      .catch(console.error);
  }, [queueRetention, setTransferJobs]);

  // 重新查詢本機磁碟掛載點與剩餘空間（防重疊請求，內容無異動時避免無謂重繪）
  const refreshSystemLocations = useCallback(
    async (options?: { initPaths?: boolean; showSpinner?: boolean }) => {
      if (isFetchingLocationsRef.current) return;
      isFetchingLocationsRef.current = true;
      if (options?.showSpinner) {
        setRefreshingDrives(true);
      }
      try {
        const locs = await apiGetSystemLocations();
        setSystemLocations((prev) =>
          areSystemLocationsEqual(prev, locs) ? prev : locs
        );
        if (options?.initPaths && locs.homeDir) {
          initDefaultPaths(locs.homeDir);
        }
      } catch (err) {
        console.error(err);
      } finally {
        isFetchingLocationsRef.current = false;
        if (options?.showSpinner) {
          setRefreshingDrives(false);
        }
      }
    },
    [initDefaultPaths]
  );

  // 初始化系統掛載點、背景佇列事件監聽，以及磁碟空間即時輪詢 / 視窗焦點同步
  useEffect(() => {
    refreshSystemLocations({ initPaths: true });

    apiListTransferJobs()
      .then((jobs) => setTransferJobs(jobs))
      .catch(console.error);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        refreshSystemLocations();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    const drivesTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshSystemLocations();
      }
    }, DRIVES_POLL_INTERVAL_MS);

    let disposed = false;
    let unlistenFn: (() => void) | null = null;
    let unlistenFsFn: (() => void) | null = null;
    let unlistenChecksumFn: (() => void) | null = null;
    const announcedCompletedIds = new Set<string>();
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      listen<TransferJobSnapshot[]>("queue://updated", (event) => {
        setTransferJobs(event.payload);
        for (const job of event.payload) {
          if (
            job.status === "completed" &&
            !announcedCompletedIds.has(job.id)
          ) {
            announcedCompletedIds.add(job.id);
            triggerRefresh();
            const { t: curT, format: curFmt } = i18nRef.current;
            const count = job.processedFiles || job.totalFiles || 0;
            const completedTemplate =
              job.jobType === "copy"
                ? curT.toasts.jobCompletedCopy
                : job.jobType === "move"
                ? curT.toasts.jobCompletedMove
                : job.jobType === "trash"
                ? curT.toasts.jobCompletedTrash
                : curT.toasts.jobCompletedDelete;
            notify(curFmt(completedTemplate, { count }));
          }
        }
      })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenFn = fn;
          }
        })
        .catch(console.error);

      listen<{ paths: string[] }>("fs://dir-changed", (event) => {
        const changedPaths = event.payload?.paths ?? [];
        if (changedPaths.length === 0) return;
        const st = useAppStore.getState();
        const openDirs: string[] = [];
        const leftTab = st.panes.left.tabs.find(
          (tab) => tab.id === st.panes.left.activeTabId
        );
        if (leftTab?.path) openDirs.push(leftTab.path);
        const rightTab = st.panes.right.tabs.find(
          (tab) => tab.id === st.panes.right.activeTabId
        );
        if (rightTab?.path) openDirs.push(rightTab.path);
        if (doesDirChangeAffectPanes(changedPaths, openDirs)) {
          triggerRefresh();
        }
      })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenFsFn = fn;
          }
        })
        .catch(console.error);

      listen<import("./types").ChecksumProgressEvent>(
        "checksum-progress",
        (event) => {
          if (event.payload) {
            useAppStore.getState().updateChecksumProgress(event.payload);
          }
        }
      )
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenChecksumFn = fn;
          }
        })
        .catch(console.error);
    }

    return () => {
      disposed = true;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(drivesTimer);
      if (unlistenFn) unlistenFn();
      if (unlistenFsFn) unlistenFsFn();
      if (unlistenChecksumFn) unlistenChecksumFn();
    };
  }, [refreshSystemLocations, notify, setTransferJobs, triggerRefresh]);

  // 每次手動重新整理 (F5) 或檔案傳輸 / 刪除 / 異動完成時，同步刷新磁碟清單與剩餘容量
  useEffect(() => {
    if (refreshVersion > 0) {
      refreshSystemLocations();
    }
  }, [refreshVersion, refreshSystemLocations]);

  const handleEntriesLoaded = useCallback(
    (pane: PaneId, entries: FileEntry[]) => {
      setPaneEntriesMap((prev) => ({ ...prev, [pane]: entries }));
    },
    []
  );

  const handleArchiveEntriesLoaded = useCallback((entries: FileEntry[]) => {
    setArchiveEntries(entries);
  }, []);

  // 取得目前焦點面板與分頁（單欄主面板）
  const currentPaneState = panes.left;
  const currentTab =
    currentPaneState.tabs.find((t) => t.id === currentPaneState.activeTabId) ||
    currentPaneState.tabs[0];
  const currentEntries = paneEntriesMap.left || [];
  const selectedEntries = currentEntries.filter((e) =>
    currentTab?.selectedPaths.includes(e.path)
  );
  const selectedArchiveEntry = archiveInspector?.selectedEntryPath
    ? archiveEntries.find((e) => e.path === archiveInspector.selectedEntryPath) ||
      null
    : null;
  const previewSelectedEntries = selectedArchiveEntry
    ? [selectedArchiveEntry]
    : selectedEntries;

  const handleNavigatePreviewImage = useCallback(
    (action: PreviewNavigationAction) => {
      if (selectedArchiveEntry && archiveInspector) {
        const imageEntries = archiveEntries.filter(
          (e) => !e.isDir && e.kind === "image"
        );
        if (imageEntries.length === 0) return;
        let nextIdx: number;
        if (action === "first") {
          nextIdx = 0;
        } else if (action === "last") {
          nextIdx = imageEntries.length - 1;
        } else {
          if (imageEntries.length <= 1) return;
          const idx = imageEntries.findIndex(
            (e) => e.path === selectedArchiveEntry.path
          );
          if (idx < 0) return;
          nextIdx = (idx + action + imageEntries.length) % imageEntries.length;
        }
        selectArchiveEntry(imageEntries[nextIdx].path);
        return;
      }

      if (selectedEntries.length !== 1) return;
      const current = selectedEntries[0];
      const imageEntries = currentEntries.filter(
        (e) => !e.isDir && e.kind === "image"
      );
      if (imageEntries.length === 0) return;
      let nextIdx: number;
      if (action === "first") {
        nextIdx = 0;
      } else if (action === "last") {
        nextIdx = imageEntries.length - 1;
      } else {
        if (imageEntries.length <= 1) return;
        const idx = imageEntries.findIndex((e) => e.path === current.path);
        if (idx < 0) return;
        nextIdx = (idx + action + imageEntries.length) % imageEntries.length;
      }
      const nextPath = imageEntries[nextIdx].path;
      setTabSelection("left", [nextPath], nextPath);
    },
    [
      archiveEntries,
      archiveInspector,
      currentEntries,
      selectArchiveEntry,
      selectedArchiveEntry,
      selectedEntries,
      setTabSelection,
    ]
  );

  // 執行佇列貼上（優先讀取系統剪貼簿，若衝突策略為 ask 且有同名檔案，先彈出互動詢問對話框）
  const executePasteToDir = useCallback(
    async (targetDirPath: string) => {
      let sources: string[] = [];
      let jobType: "copy" | "move" = "copy";

      // 1. 優先查詢系統剪貼簿 (支援 Windows / macOS / Linux 檔案總管外部複製)
      try {
        const sys = await apiGetSystemClipboardFiles();
        if (sys && sys.paths.length > 0) {
          sources = sys.paths;
          jobType = sys.is_cut ? "move" : "copy";
        }
      } catch (err) {
        console.error("apiGetSystemClipboardFiles failed:", err);
      }

      // 2. 若系統剪貼簿未包含檔案，回退使用內部 Zustand 剪貼簿
      if (sources.length === 0 && clipboard && clipboard.paths.length > 0) {
        sources = clipboard.paths;
        jobType = clipboard.mode === "cut" ? "move" : "copy";
      }

      if (sources.length === 0) {
        notify(t.toasts.clipboardEmpty);
        return;
      }

      try {
        if (conflictStrategy === "ask") {
          const conflicts = await apiCheckTransferConflicts(
            sources,
            targetDirPath
          );
          if (conflicts.length > 0) {
            const pendingSources = [...sources];
            if (jobType === "move") {
              setClipboard(null);
            }
            setPendingConflictPrompt({
              jobType,
              sources: pendingSources,
              destination: targetDirPath,
              conflicts,
            });
            return;
          }
        }
        await apiEnqueueTransfer(
          jobType,
          sources,
          targetDirPath,
          conflictStrategy
        );
        if (jobType === "move") {
          setClipboard(null);
        }
        setShowQueueDrawer(true);
        notify(
          format(t.toasts.enqueuedTransfer, {
            action:
              jobType === "move" ? t.toasts.enqueuedMove : t.toasts.enqueuedCopy,
            count: sources.length,
          })
        );
      } catch (err) {
        notify(format(t.toasts.pasteFailed, { error: String(err) }));
      }
    },
    [
      clipboard,
      conflictStrategy,
      format,
      notify,
      setClipboard,
      setPendingConflictPrompt,
      setShowQueueDrawer,
      t,
    ]
  );

  // 處理自外部或原生拖入應用程式的實體檔案
  const handleExternalDroppedFiles = useCallback(
    async (sources: string[], targetDirPath: string) => {
      const normTarget = targetDirPath.replace(/\\/g, "/").replace(/\/$/, "");
      const validSources = sources
        .map((p) => p.replace(/\\/g, "/"))
        .filter((p) => {
          const normP = p.replace(/\/$/, "");
          if (normP.toLowerCase() === normTarget.toLowerCase()) return false;
          // 若父目錄已是目標目錄，且無額外意圖，則略過多餘操作
          const lastSlash = normP.lastIndexOf("/");
          if (lastSlash > 0) {
            const parentDir = normP.substring(0, lastSlash);
            if (parentDir.toLowerCase() === normTarget.toLowerCase()) {
              return false;
            }
          }
          return true;
        });
      if (validSources.length === 0) return;

      const currentDragPayload = useAppStore.getState().dragPayload;
      const isInternal =
        currentDragPayload &&
        currentDragPayload.paths.length > 0 &&
        currentDragPayload.paths.some((p) =>
          validSources.includes(p.replace(/\\/g, "/"))
        );

      if (isInternal) {
        useAppStore.getState().setDragPayload(null);
      }

      const jobType = "copy"; // 拖入預設為複製
      try {
        if (conflictStrategy === "ask") {
          const conflicts = await apiCheckTransferConflicts(
            validSources,
            targetDirPath
          );
          if (conflicts.length > 0) {
            setPendingConflictPrompt({
              jobType,
              sources: validSources,
              destination: targetDirPath,
              conflicts,
            });
            return;
          }
        }
        await apiEnqueueTransfer(
          jobType,
          validSources,
          targetDirPath,
          conflictStrategy
        );
        setShowQueueDrawer(true);
        notify(
          isInternal
            ? format(t.toasts.dropEnqueuedInternal, {
                count: validSources.length,
                dest: targetDirPath,
              })
            : format(t.toasts.dropEnqueuedExternal, {
                count: validSources.length,
              })
        );
      } catch (err) {
        notify(format(t.toasts.dropFailed, { error: String(err) }));
      }
    },
    [conflictStrategy, format, notify, setPendingConflictPrompt, setShowQueueDrawer, t]
  );

  const panesRef = useRef(panes);
  panesRef.current = panes;
  const activePaneRef = useRef(activePane);
  activePaneRef.current = activePane;
  const handleExternalDroppedFilesRef = useRef(handleExternalDroppedFiles);
  handleExternalDroppedFilesRef.current = handleExternalDroppedFiles;
  const lastNativeDropRef = useRef<{ signature: string; atMs: number } | null>(
    null
  );

  // 監聽外部實體檔案拖入 (Tauri 2 原生 onDragDropEvent，跨 Windows / Linux / macOS)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    async function registerNativeDragDrop() {
      try {
        if (disposed) return;
        const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type === "drop") {
            const droppedPaths = event.payload.paths;
            if (!droppedPaths || droppedPaths.length === 0) return;

            // 將實體像素轉為 CSS 邏輯像素
            const clientX = event.payload.position.x / window.devicePixelRatio;
            const clientY = event.payload.position.y / window.devicePixelRatio;
            const targetEl = document.elementFromPoint(clientX, clientY);

            // 1. 若落在特定資料夾或書籤/磁碟區
            const dropFolderEl = targetEl?.closest("[data-drop-folder-path]");
            const folderPath = dropFolderEl?.getAttribute("data-drop-folder-path");

            // 2. 若落在特定分頁標籤
            const tabEl = targetEl?.closest("[data-tab-path]");
            const tabPath = tabEl?.getAttribute("data-tab-path");

            // 3. 若落在特定面板內容區
            const paneEl = targetEl?.closest("[data-pane-id]");
            const paneId = paneEl?.getAttribute("data-pane-id") as "left" | "right" | null;

            let targetDir: string | null = null;
            if (folderPath) {
              targetDir = folderPath;
            } else if (tabPath) {
              targetDir = tabPath;
            } else if (paneId && panesRef.current[paneId]) {
              const pState = panesRef.current[paneId];
              const tab = pState.tabs.find((t) => t.id === pState.activeTabId);
              targetDir = tab?.path || null;
            } else {
              const currentActive = activePaneRef.current;
              const pState = panesRef.current[currentActive];
              const tab = pState?.tabs.find((t) => t.id === pState.activeTabId);
              targetDir = tab?.path || null;
            }

            if (targetDir) {
              const normTarget = targetDir
                .replace(/\\/g, "/")
                .replace(/\/+$/, "")
                .toLowerCase();
              const normPaths = [...droppedPaths]
                .map((p) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase())
                .sort();
              const signature = `${normTarget}|${normPaths.join("\0")}`;
              const now = Date.now();
              if (
                lastNativeDropRef.current &&
                lastNativeDropRef.current.signature === signature &&
                now - lastNativeDropRef.current.atMs < 500
              ) {
                return;
              }
              lastNativeDropRef.current = { signature, atMs: now };
              handleExternalDroppedFilesRef.current(droppedPaths, targetDir);
            }
          }
        });
        if (disposed) {
          unlisten();
          return;
        }
        unlistenFn = unlisten;
      } catch (err) {
        console.error("Failed to register onDragDropEvent:", err);
      }
    }

    registerNativeDragDrop();
    return () => {
      disposed = true;
      if (unlistenFn) unlistenFn();
    };
  }, []);

  // 視窗獲得焦點或載入時，同步檢查系統剪貼簿是否有複製的實體檔案
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const syncSystemClipboard = async () => {
      try {
        const sys = await apiGetSystemClipboardFiles();
        if (sys && sys.paths.length > 0) {
          setClipboard({
            mode: sys.is_cut ? "cut" : "copy",
            paths: sys.paths,
          });
        }
      } catch {}
    };

    window.addEventListener("focus", syncSystemClipboard);
    syncSystemClipboard();
    return () => {
      window.removeEventListener("focus", syncSystemClipboard);
    };
  }, [setClipboard]);

  // 執行快捷鍵對應動作
  const executeShortcutAction = useCallback(
    async (actionId: ShortcutActionId) => {
      if (!currentTab) return;

      switch (actionId) {
        case "rename_selected": {
          if (selectedEntries.length === 1) {
            setInlineRenameTargetPath(selectedEntries[0].path);
          } else if (selectedEntries.length > 1) {
            setBatchRenameTargets(selectedEntries);
            setBatchRenameModalOpen(true);
          } else {
            notify(t.toasts.selectToRename);
          }
          break;
        }
        case "batch_rename": {
          const targets =
            selectedEntries.length > 0 ? selectedEntries : currentEntries;
          if (targets.length === 0) {
            notify(t.toasts.noItemsToBatchRename);
            return;
          }
          setBatchRenameTargets(targets);
          setBatchRenameModalOpen(true);
          break;
        }
        case "copy_selected": {
          if (selectedEntries.length === 0) return;
          const paths = selectedEntries.map((e) => e.path);
          setClipboard({
            mode: "copy",
            paths,
          });
          apiSetSystemClipboardFiles(paths, false);
          notify(
            format(t.toasts.copiedToClipboard, {
              count: selectedEntries.length,
            })
          );
          break;
        }
        case "cut_selected": {
          if (selectedEntries.length === 0) return;
          const paths = selectedEntries.map((e) => e.path);
          setClipboard({
            mode: "cut",
            paths,
          });
          apiSetSystemClipboardFiles(paths, true);
          notify(
            format(t.toasts.cutToClipboard, {
              count: selectedEntries.length,
            })
          );
          break;
        }
        case "paste_items": {
          await executePasteToDir(currentTab.path);
          break;
        }
        case "trash_selected": {
          if (selectedEntries.length === 0) return;
          if (confirmDelete) {
            setPendingDeletePrompt({
              jobType: "trash",
              items: selectedEntries,
            });
          } else {
            await apiEnqueueTransfer(
              "trash",
              selectedEntries.map((e) => e.path),
              null,
              conflictStrategy
            );
            setShowQueueDrawer(true);
            notify(
              format(t.toasts.enqueuedTrash, {
                count: selectedEntries.length,
              })
            );
          }
          break;
        }
        case "delete_permanent": {
          if (selectedEntries.length === 0) return;
          if (confirmDelete) {
            setPendingDeletePrompt({
              jobType: "delete",
              items: selectedEntries,
            });
          } else {
            await apiEnqueueTransfer(
              "delete",
              selectedEntries.map((e) => e.path),
              null,
              conflictStrategy
            );
            setShowQueueDrawer(true);
            notify(
              format(t.toasts.enqueuedDelete, {
                count: selectedEntries.length,
              })
            );
          }
          break;
        }
        case "new_tab": {
          addTab(activePane, currentTab.path, "none", true);
          break;
        }
        case "close_tab": {
          if (currentTab.locked) {
            notify(t.toasts.tabLockedCannotClose);
          } else {
            closeTab(activePane, currentTab.id);
          }
          break;
        }
        case "lock_tab": {
          toggleTabLock(activePane, currentTab.id);
          notify(
            currentTab.locked ? t.toasts.tabUnlocked : t.toasts.tabLockedMsg
          );
          break;
        }
        case "refresh": {
          triggerRefresh();
          notify(t.toasts.refreshedCache);
          break;
        }
        case "new_folder": {
          const folderName = `${t.filePane.newFolderDefaultName}_${Date.now()
            .toString()
            .slice(-4)}`;
          try {
            const created = await apiCreateDirectory(
              currentTab.path,
              folderName
            );
            triggerRefresh();
            setTabSelection(activePane, [created], created);
            setInlineRenameTargetPath(created);
          } catch (err) {
            notify(
              format(t.toasts.createFolderFailed, { error: String(err) })
            );
          }
          break;
        }
        case "select_all": {
          const allPaths = currentEntries.map((e) => e.path);
          setTabSelection(
            activePane,
            allPaths,
            allPaths[allPaths.length - 1] || null
          );
          break;
        }
        case "focus_search": {
          leftSearchRef.current?.focus();
          break;
        }
        case "go_up": {
          const parts = currentTab.path.replace(/\/+$/, "").split("/");
          if (parts.length > 1) {
            parts.pop();
            const parent =
              parts.length === 1 && parts[0].endsWith(":")
                ? `${parts[0]}/`
                : parts.length === 1 && parts[0] === ""
                ? "/"
                : parts.join("/");
            navigateTab("left", parent);
          }
          break;
        }
        case "toggle_queue": {
          setShowQueueDrawer(!showQueueDrawer);
          break;
        }
        case "toggle_sidebar": {
          setShowSidebar(!showSidebar);
          break;
        }
        case "toggle_hidden": {
          setShowHiddenFiles(!showHiddenFiles);
          break;
        }
        case "open_terminal": {
          await apiOpenTerminal(currentTab.path);
          break;
        }
        case "open_details": {
          if (selectedEntries.length > 0) {
            openDetailsModal(selectedEntries.map((e) => e.path));
          } else {
            openDetailsModal([currentTab.path], true);
          }
          break;
        }
      }
    },
    [
      currentTab,
      selectedEntries,
      currentEntries,
      activePane,
      conflictStrategy,
      confirmDelete,
      setPendingDeletePrompt,
      showQueueDrawer,
      showSidebar,
      showHiddenFiles,
      addTab,
      closeTab,
      toggleTabLock,
      triggerRefresh,
      setTabSelection,
      navigateTab,
      setShowHiddenFiles,
      setShowSidebar,
      setClipboard,
      setShowQueueDrawer,
      executePasteToDir,
      openDetailsModal,
      notify,
      t,
      format,
    ]
  );

  // 全域自訂快捷鍵攔截器
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 攔截瀏覽器原生非預期熱鍵（如 Ctrl+R / Cmd+R 重新整理網頁、Ctrl+P / Cmd+P 列印、Ctrl+S / Cmd+S 另存網頁）
      if (isBrowserHotkeySuppressed(e)) {
        e.preventDefault();
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        batchRenameModalOpen ||
        settingsModalOpen ||
        pendingDeletePrompt ||
        detailsModalOpen
      )
        return;

      // Alt+Left / Alt+Right 歷史上一頁 / 下一頁導覽
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        e.preventDefault();
        if (e.key === "ArrowLeft") {
          goBack(activePane);
        } else {
          goForward(activePane);
        }
        return;
      }

      // Enter 直接進入目錄或開啟檔案
      if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        selectedEntries.length === 1
      ) {
        e.preventDefault();
        const item = selectedEntries[0];
        if (item.isDir) {
          navigateTab(activePane, item.path);
        } else if (
          isSupportedArchiveEntry(item) &&
          isArchivePluginEnabled(useAppStore.getState().pluginsConfig)
        ) {
          useAppStore.getState().openArchiveInspector(item.path);
        } else if (!isVirtualArchivePath(item.path)) {
          apiOpenItem(item.path).catch((err) => notify(String(err)));
        }
        return;
      }

      const combo = keyboardEventToCombo(e);
      const matched = keybindings.find(
        (kb) => kb.keyCombo.toLowerCase() === combo.toLowerCase()
      );
      if (matched) {
        e.preventDefault();
        executeShortcutAction(matched.id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    keybindings,
    batchRenameModalOpen,
    settingsModalOpen,
    pendingDeletePrompt,
    detailsModalOpen,
    selectedEntries,
    activePane,
    navigateTab,
    goBack,
    goForward,
    executeShortcutAction,
    notify,
  ]);

  // 處理右鍵選單動作
  const handleContextMenuAction = async (
    action: ContextMenuActionId,
    entry: FileEntry | null
  ) => {
    const pane = contextMenu.pane;
    const dirPath = contextMenu.currentDirPath;
    const sel = contextMenu.selectedEntries;

    try {
      switch (action) {
        case "open_dir":
          if (entry) navigateTab(pane, entry.path);
          break;
        case "open_in_new_tab":
          if (entry) addTab(pane, entry.path, "#3b82f6");
          break;
        case "open_archive_inspector":
          if (entry) {
            useAppStore.getState().openArchiveInspector(entry.path);
          }
          break;
        case "bookmark_dir":
          if (entry) {
            addBookmark(entry.name, entry.path);
            notify(format(t.toasts.bookmarkAdded, { name: entry.name }));
          }
          break;
        case "bookmark_selected_dirs": {
          const selectedDirs = sel.filter((e) => e.isDir);
          if (selectedDirs.length > 0) {
            const added = addBookmarks(
              selectedDirs.map((d) => ({ label: d.name, path: d.path }))
            );
            notify(
              format(t.toasts.batchBookmarksAdded, {
                added,
                selected: selectedDirs.length,
              })
            );
          }
          break;
        }
        case "open_terminal_here":
          if (entry) await apiOpenTerminal(entry.path);
          break;
        case "open_terminal_current":
          await apiOpenTerminal(dirPath);
          break;
        case "open_system":
          if (entry) await apiOpenItem(entry.path);
          break;
        case "extract_archive":
          if (entry) {
            notify(format(t.toasts.extracting, { name: entry.name }));
            const pw =
              useAppStore.getState().archivePasswords[
                normalizeArchivePasswordKey(entry.path)
              ];
            const outDir = await apiExtractArchive(entry.path, undefined, pw);
            triggerRefresh();
            const normalizedOut = outDir.replace(/\\/g, "/");
            setTabSelection(pane, [normalizedOut], normalizedOut);
            notify(format(t.toasts.extractedTo, { dir: outDir }));
          }
          break;
        case "compute_checksum":
          if (entry) {
            setShowPreviewPanel(true);
            const res = await useAppStore
              .getState()
              .computeFileChecksum(entry.path, "sha256");
            if (res && !res.cancelled && res.digest) {
              notify(
                format(t.toasts.checksumShort, {
                  hash: res.digest.slice(0, 16),
                })
              );
            }
          }
          break;
        case "new_folder": {
          const created = await apiCreateDirectory(
            dirPath,
            `${t.filePane.newFolderDefaultName}_${Date.now()
              .toString()
              .slice(-4)}`
          );
          triggerRefresh();
          setTabSelection(pane, [created], created);
          setInlineRenameTargetPath(created);
          break;
        }
        case "new_file": {
          const created = await apiCreateFile(
            dirPath,
            `new_file_${Date.now().toString().slice(-4)}.txt`
          );
          triggerRefresh();
          setTabSelection(pane, [created], created);
          setInlineRenameTargetPath(created);
          break;
        }
        case "refresh_force":
          triggerRefresh();
          break;
        case "paste_here":
          await executePasteToDir(dirPath);
          break;
        case "inline_rename":
          if (entry) setInlineRenameTargetPath(entry.path);
          break;
        case "batch_rename":
          setBatchRenameTargets(sel);
          setBatchRenameModalOpen(true);
          break;
        case "copy": {
          const paths = sel.map((s) => s.path);
          setClipboard({ mode: "copy", paths });
          apiSetSystemClipboardFiles(paths, false);
          notify(format(t.toasts.copiedItems, { count: sel.length }));
          break;
        }
        case "cut": {
          const paths = sel.map((s) => s.path);
          setClipboard({ mode: "cut", paths });
          apiSetSystemClipboardFiles(paths, true);
          notify(format(t.toasts.cutItems, { count: sel.length }));
          break;
        }
        case "compress_zip":
          if (sel.length > 0) {
            const baseName =
              sel.length === 1
                ? `${sel[0].name}.zip`
                : `Archive_${Date.now()}.zip`;
            const outZip = `${dirPath.replace(/\/+$/, "")}/${baseName}`;
            notify(format(t.toasts.compressing, { name: baseName }));
            const createdZip = await apiCompressToZip(
              sel.map((s) => s.path),
              outZip
            );
            triggerRefresh();
            const normalizedZip = (createdZip || outZip).replace(/\\/g, "/");
            setTabSelection(pane, [normalizedZip], normalizedZip);
            notify(format(t.toasts.archiveCreated, { name: baseName }));
          }
          break;
        case "copy_path":
          if (entry) {
            await navigator.clipboard.writeText(entry.path);
            notify(format(t.toasts.pathCopied, { path: entry.path }));
          }
          break;
        case "reveal_in_shell":
          if (entry) await apiRevealInShell(entry.path);
          break;
        case "native_context_menu": {
          const paths = entry
            ? sel.length > 0
              ? sel.map((s) => s.path)
              : [entry.path]
            : [];
          await openNativeContextMenu(paths, dirPath);
          break;
        }
        case "trash":
          if (sel.length > 0) {
            if (confirmDelete) {
              setPendingDeletePrompt({
                jobType: "trash",
                items: sel,
              });
            } else {
              await apiEnqueueTransfer(
                "trash",
                sel.map((s) => s.path),
                null,
                conflictStrategy
              );
              setShowQueueDrawer(true);
              notify(format(t.toasts.enqueuedTrash, { count: sel.length }));
            }
          }
          break;
        case "delete_permanent":
          if (sel.length > 0) {
            if (confirmDelete) {
              setPendingDeletePrompt({
                jobType: "delete",
                items: sel,
              });
            } else {
              await apiEnqueueTransfer(
                "delete",
                sel.map((s) => s.path),
                null,
                conflictStrategy
              );
              setShowQueueDrawer(true);
              notify(format(t.toasts.enqueuedDelete, { count: sel.length }));
            }
          }
          break;
        case "details":
          if (sel.length > 0) {
            openDetailsModal(sel.map((s) => s.path));
          } else if (entry) {
            openDetailsModal([entry.path]);
          } else {
            openDetailsModal([dirPath], true);
          }
          break;
        case "details_current":
          openDetailsModal([dirPath], true);
          break;
      }
    } catch (err) {
      notify(format(t.toasts.actionFailed, { error: String(err) }));
    }
  };

  const handleDropFilesToDir = useCallback(
    async (targetDirPath: string) => {
      if (!dragPayload || dragPayload.paths.length === 0) return;
      const sources = dragPayload.paths;
      setDragPayload(null);
      if (conflictStrategy === "ask") {
        const conflicts = await apiCheckTransferConflicts(
          sources,
          targetDirPath
        );
        if (conflicts.length > 0) {
          setPendingConflictPrompt({
            jobType: "move",
            sources,
            destination: targetDirPath,
            conflicts,
          });
          return;
        }
      }
      await apiEnqueueTransfer(
        "move",
        sources,
        targetDirPath,
        conflictStrategy
      );
      setShowQueueDrawer(true);
      notify(
        format(t.toasts.dropEnqueuedInternal, {
          count: sources.length,
          dest: targetDirPath,
        })
      );
    },
    [
      conflictStrategy,
      dragPayload,
      format,
      notify,
      setDragPayload,
      setPendingConflictPrompt,
      setShowQueueDrawer,
      t,
    ]
  );

  const runningJobsCount = transferJobs.filter(
    (j) => j.status === "running" || j.status === "scanning" || j.status === "queued"
  ).length;

  return (
    <div
      style={{ fontFamily: fontSettings.fontFamily }}
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none"
    >
      {/* 頂部全域功能列 */}
      <header className="h-11 px-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 text-xs">
        {/* 左側品牌與快速工具 */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-2 py-1 rounded-md bg-accent-600/15 border border-accent-500/30 text-accent-400 font-semibold">
            <FolderKanban size={16} />
            <span>Rust File Manager</span>
            {appVersion && (
              <span className="text-[10px] font-mono text-accent-300/80 font-normal">
                v{appVersion.replace(/^v/, "")}
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            type="button"
            disabled={selectedEntries.length === 0}
            onClick={() => executeShortcutAction("copy_selected")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-40"
            title={t.toolbar.copyTooltip}
          >
            <Copy size={13} />
            <span>{t.common.copy}</span>
          </button>
          <button
            type="button"
            disabled={selectedEntries.length === 0}
            onClick={() => executeShortcutAction("cut_selected")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-40"
            title={t.toolbar.cutTooltip}
          >
            <Scissors size={13} />
            <span>{t.common.cut}</span>
          </button>
          <button
            type="button"
            disabled={!clipboard}
            onClick={() => executeShortcutAction("paste_items")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-emerald-400 disabled:opacity-40"
            title={t.toolbar.pasteTooltip}
          >
            <ClipboardPaste size={13} />
            <span>
              {t.common.paste}
              {clipboard ? ` (${clipboard.paths.length})` : ""}
            </span>
          </button>

          <button
            type="button"
            disabled={selectedEntries.length === 0}
            onClick={() => executeShortcutAction("trash_selected")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-rose-500/20 text-rose-400 disabled:opacity-40"
            title={t.toolbar.deleteTooltip}
          >
            <Trash2 size={13} />
            <span>{t.common.delete}</span>
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            type="button"
            onClick={() => executeShortcutAction("batch_rename")}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 font-medium"
            title={t.toolbar.batchRenameTooltip}
          >
            <Wand2 size={13} />
            <span>{t.toolbar.batchRename}</span>
          </button>

          {lastUndoRenamePairs.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const count = await apiUndoBatchRename(lastUndoRenamePairs);
                  setLastUndoRenamePairs([]);
                  triggerRefresh();
                  notify(format(t.toasts.undoBatchRenameSuccess, { count }));
                } catch (err) {
                  notify(
                    format(t.toasts.undoBatchRenameFailed, {
                      error: String(err),
                    })
                  );
                }
              }}
              className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300"
              title={t.toolbar.undoBatchRenameTooltip}
            >
              <RotateCcw size={13} />
              <span>{t.toolbar.undoBatchRename}</span>
            </button>
          )}
        </div>

        {/* 右側字體大小快捷微調、雙欄切換、任務佇列與設定 */}
        <div className="flex items-center gap-1.5">
          {/* 字體大小快速微調 (同時微調檔案列表與全域 UI 字體) */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-md px-1.5 py-0.5 gap-1">
            <Type size={13} className="text-slate-400" />
            <button
              type="button"
              onClick={() =>
                updateFontSettings({
                  fontSizePx: Math.max(11, fontSettings.fontSizePx - 1),
                  uiFontSizePx: Math.max(
                    11,
                    (fontSettings.uiFontSizePx || 14) - 1
                  ),
                })
              }
              className="px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 font-mono"
              title={t.toolbar.decreaseFontTooltip}
            >
              A-
            </button>
            <span
              className="text-[11px] font-mono text-accent-400 px-1"
              title={format(t.toolbar.fontSizeTooltip, {
                listSize: fontSettings.fontSizePx,
                uiSize: fontSettings.uiFontSizePx || 14,
              })}
            >
              {fontSettings.fontSizePx}px
            </span>
            <button
              type="button"
              onClick={() =>
                updateFontSettings({
                  fontSizePx: Math.min(24, fontSettings.fontSizePx + 1),
                  uiFontSizePx: Math.min(
                    22,
                    (fontSettings.uiFontSizePx || 14) + 1
                  ),
                })
              }
              className="px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 font-mono"
              title={t.toolbar.increaseFontTooltip}
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowHiddenFiles(!showHiddenFiles)}
            className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
              showHiddenFiles
                ? "bg-accent-600/20 border-accent-500/50 text-accent-300"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
            title={t.toolbar.hiddenFilesTooltip}
          >
            {showHiddenFiles ? <Eye size={13} /> : <EyeOff size={13} />}
            <span className="hidden lg:inline">{t.toolbar.hiddenFiles}</span>
          </button>

          <button
            type="button"
            data-testid="toolbar-sidebar-toggle"
            onClick={() => setShowSidebar(!showSidebar)}
            className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
              showSidebar
                ? "bg-accent-600/20 border-accent-500/50 text-accent-300"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
            title={t.toolbar.sidebarTooltip}
          >
            <PanelLeft size={13} />
            <span className="hidden xl:inline">{t.toolbar.sidebar}</span>
          </button>

          <button
            type="button"
            data-testid="toolbar-drivebar-toggle"
            onClick={() => setShowDriveBar(!showDriveBar)}
            className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
              showDriveBar
                ? "bg-accent-600/20 border-accent-500/50 text-accent-300"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
            title={t.toolbar.drivesTooltip}
          >
            <HardDrive size={13} />
            <span className="hidden xl:inline">{t.toolbar.drives}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPreviewPanel(!showPreviewPanel)}
            className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
              showPreviewPanel
                ? "bg-accent-600/20 border-accent-500/50 text-accent-300"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
            title={t.toolbar.previewPanelTooltip}
          >
            <PanelRight size={13} />
            <span className="hidden xl:inline">{t.toolbar.previewPanel}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(!showQueueDrawer)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors ${
              runningJobsCount > 0
                ? "bg-amber-500/20 border-amber-500/50 text-amber-300 animate-pulse"
                : showQueueDrawer
                ? "bg-accent-600/20 border-accent-500/50 text-accent-300"
                : "bg-slate-950 border-slate-800 text-slate-300"
            }`}
            title={t.toolbar.queueTooltip}
          >
            <Activity size={13} />
            <span>
              {format(t.toolbar.queueLabel, { count: transferJobs.length })}
            </span>
          </button>

          <button
            type="button"
            data-testid="toolbar-theme-toggle"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="p-1.5 rounded bg-slate-950 border border-slate-800 hover:border-slate-700 text-amber-400 transition-colors"
            title={
              resolvedTheme === "dark"
                ? t.toolbar.themeSwitchToLightTooltip
                : t.toolbar.themeSwitchToDarkTooltip
            }
          >
            {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            type="button"
            onClick={() => executeShortcutAction("open_terminal")}
            className="p-1.5 rounded bg-slate-950 border border-slate-800 hover:border-slate-700 text-cyan-400"
            title={t.toolbar.openTerminalTooltip}
          >
            <Terminal size={14} />
          </button>

          <button
            type="button"
            data-testid="toolbar-settings"
            onClick={() => {
              setSettingsInitialTab("appearance");
              setSettingsModalOpen(true);
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
            title={t.toolbar.settingsTooltip}
          >
            <Settings size={13} />
            <span>{t.toolbar.settings}</span>
          </button>
        </div>
      </header>

      {/* 主工作區：左側書籤邊欄 + 上方磁碟列與主檔案面板 + 右側預覽面板 */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {showSidebar && (
          <Sidebar
            systemLocations={systemLocations}
            onDropFilesToDir={handleDropFilesToDir}
          />
        )}

        <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          {showDriveBar && (
            <DriveBar
              systemLocations={systemLocations}
              refreshingDrives={refreshingDrives}
              onRefreshDrives={() =>
                refreshSystemLocations({ showSpinner: true })
              }
              onDropFilesToDir={handleDropFilesToDir}
            />
          )}

          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
            <FilePane
            pane="left"
            searchInputRef={leftSearchRef}
            inlineRenameTargetPath={
              activePane === "left" ? inlineRenameTargetPath : null
            }
            onSetInlineRenameTarget={setInlineRenameTargetPath}
            onOpenContextMenu={async (e, p, entry, sel, dirPath) => {
              if (e.shiftKey && supportsNativeMenu) {
                setContextMenu((prev) => ({ ...prev, visible: false }));
                const paths = entry
                  ? sel.length > 0
                    ? sel.map((item) => item.path)
                    : [entry.path]
                  : [];
                await openNativeContextMenu(paths, dirPath);
                return;
              }
              try {
                const sys = await apiGetSystemClipboardFiles();
                if (sys && sys.paths.length > 0) {
                  setClipboard({
                    mode: sys.is_cut ? "cut" : "copy",
                    paths: sys.paths,
                  });
                }
              } catch {}
              setContextMenu({
                visible: true,
                x: e.clientX,
                y: e.clientY,
                pane: p,
                targetEntry: entry,
                selectedEntries: sel,
                currentDirPath: dirPath,
              });
            }}
            onEntriesLoaded={handleEntriesLoaded}
            onNotify={notify}
          />

          {archiveInspector && (
            <ArchivePane onEntriesLoaded={handleArchiveEntriesLoaded} />
          )}
          </div>
        </main>

        {showPreviewPanel && (
          <PreviewPanel
            selectedEntries={previewSelectedEntries}
            currentDirPath={currentTab?.path || ""}
            onNotify={notify}
            onNavigatePreview={handleNavigatePreviewImage}
            onBatchRename={() => {
              setBatchRenameTargets(selectedEntries);
              setBatchRenameModalOpen(true);
            }}
          />
        )}
      </div>

      {/* 底部佇列面板 */}
      <QueueDrawer />

      {/* 通知 Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900/95 border border-accent-500/50 text-xs text-white shadow-2xl flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-accent-400 animate-ping" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 右鍵功能選單 */}
      <ContextMenu
        menu={contextMenu}
        hasClipboard={Boolean(clipboard && clipboard.paths.length > 0)}
        supportsNativeMenu={supportsNativeMenu}
        onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
        onAction={handleContextMenuAction}
      />

      {/* 批次重新命名工具視窗 */}
      <BatchRenameModal
        visible={batchRenameModalOpen}
        entries={batchRenameTargets}
        onClose={() => setBatchRenameModalOpen(false)}
        onSuccess={(msg) => notify(msg)}
      />

      {/* 字形、字體大小與自訂快捷鍵設定視窗 */}
      <SettingsModal
        visible={settingsModalOpen}
        initialTab={settingsInitialTab}
        onClose={() => setSettingsModalOpen(false)}
        onNotify={notify}
      />

      {/* 同名檔案衝突詢問對話框 */}
      <ConflictDialogModal onNotify={notify} />

      {/* 刪除檔案防呆確認對話框 */}
      <DeleteConfirmModal onNotify={notify} />

      {/* 檔案或目錄詳細資訊屬性視窗 */}
      <DetailsModal
        visible={detailsModalOpen}
        targetPaths={detailsModalTargets}
        isCurrentDir={detailsModalIsCurrentDir}
        onClose={() => setDetailsModalOpen(false)}
        onNotify={notify}
      />
    </div>
  );
};
