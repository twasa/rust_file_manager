import { create } from "zustand";
import {
  apiCancelChecksum,
  apiComputeChecksum,
  apiSaveConfigFile,
} from "../api";
import {
  makeChecksumTaskKey,
  normalizeChecksumCacheKey,
} from "../utils/checksumUtils";
import {
  normalizeExtension,
  normalizeExtensionList,
} from "../utils/previewPolicy";
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarBlockHeight,
  clampSidebarWidth,
  createDefaultSidebarBlocks,
  moveSidebarBlockInList,
  reorderSidebarBlocksInList,
  sanitizeSidebarBlocks,
  sanitizeSidebarWidth,
} from "../utils/sidebarLayout";
import { sanitizeViewMode } from "../utils/viewModes";
import {
  createDefaultDetailsColumnOrder,
  reorderDetailsColumnsInList,
  sanitizeDetailsColumnOrder,
} from "../utils/detailsColumns";
import {
  moveBookmarkToGroupInList,
  normalizeBookmarkPathKey,
  reorderBookmarkGroupsInList,
  reorderBookmarksInList,
  sanitizeBookmarkGroups,
  sanitizeBookmarks,
  sortBookmarkGroupAlphabetically as sortBookmarkGroupList,
  sortBookmarksAlphabetically as sortBookmarksList,
  toggleBookmarksSortOrder,
  type BookmarkSortDirection,
} from "../utils/bookmarks";
import type { AppLanguage } from "../i18n/types";
import type {
  AccentColor,
  ActiveChecksumTask,
  ArchiveInspectorState,
  BookmarkGroup,
  BookmarkItem,
  CachedFileChecksum,
  ChecksumAlgorithm,
  ChecksumProgressEvent,
  ColorPresetId,
  ConflictStrategy,
  DetailsColumnId,
  DetailsColumnWidths,
  DragPayload,
  FileChecksumResult,
  FontSettings,
  KeybindingItem,
  LogFormat,
  LogLevel,
  PaneId,
  PendingDeletePrompt,
  QueueRetentionPolicy,
  ShortcutActionId,
  SidebarBlockConfig,
  SidebarBlockId,
  SortDirection,
  SortField,
  TabItem,
  ThemeMode,
  TransferJobSnapshot,
  ViewMode,
} from "../types";
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_COLOR_PRESET,
  DEFAULT_THEME_MODE,
  getColorPreset,
  sanitizeAccentColor,
  sanitizeColorPreset,
  sanitizeThemeMode,
} from "../theme/presets";

export const CURRENT_CONFIG_SCHEMA_VERSION = 2;

const LEGACY_BUILTIN_PLUGIN_ID_MAP: Record<string, string> = {
  "rfm.preview.pdf": "builtin.pdf",
  "rfm.preview.archive-images": "builtin.archive",
};

/**
 * Migrate legacy built-in plugin keys (`rfm.preview.*` -> `builtin.*`)
 * strictly when importing configs with `schemaVersion < 2`.
 */
export function migratePluginsConfigForSchema(
  pluginsConfig: Record<string, boolean>,
  schemaVersion: number
): Record<string, boolean> {
  const next: Record<string, boolean> = { ...pluginsConfig };
  if (schemaVersion >= CURRENT_CONFIG_SCHEMA_VERSION) {
    return next;
  }
  for (const [legacyId, builtinId] of Object.entries(LEGACY_BUILTIN_PLUGIN_ID_MAP)) {
    if (typeof next[legacyId] === "boolean") {
      if (typeof next[builtinId] !== "boolean") {
        next[builtinId] = next[legacyId];
      }
      delete next[legacyId];
    }
  }
  return next;
}

export const DEFAULT_DETAILS_COLUMN_WIDTHS: DetailsColumnWidths = {
  name: 260,
  size: 88,
  extension: 72,
  modifiedMs: 148,
};

function clampColumnWidth(field: keyof DetailsColumnWidths, width: number): number {
  const rounded = Math.round(width);
  if (field === "name") {
    return Math.max(100, Math.min(900, rounded));
  }
  return Math.max(52, Math.min(400, rounded));
}

export const TAB_COLORS = [
  { id: "none", label: "Default", hex: "transparent" },
  { id: "blue", label: "Ocean Blue", hex: "#3b82f6" },
  { id: "emerald", label: "Emerald", hex: "#10b981" },
  { id: "amber", label: "Amber", hex: "#f59e0b" },
  { id: "rose", label: "Coral Rose", hex: "#f43f5e" },
  { id: "purple", label: "Aurora Purple", hex: "#a855f7" },
  { id: "cyan", label: "Cyan", hex: "#06b6d4" },
];

export const AVAILABLE_FONTS = [
  { label: "System UI (Sans-Serif)", value: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft JhengHei', sans-serif" },
  { label: "Microsoft JhengHei", value: "'Microsoft JhengHei', 'PingFang TC', 'Noto Sans TC', sans-serif" },
  { label: "Inter / Modern Geometric", value: "'Inter', 'Segoe UI', system-ui, sans-serif" },
  { label: "JetBrains Mono / Developer Mono", value: "'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace" },
  { label: "Cascadia Code / Terminal Mono", value: "'Cascadia Code', 'Fira Code', 'Consolas', monospace" },
  { label: "Consolas / Classic Mono", value: "'Consolas', 'Courier New', monospace" },
];

export const DEFAULT_KEYBINDINGS: KeybindingItem[] = [
  {
    id: "rename_selected",
    label: "Rename (cycles stem / ext / full; multi-select opens batch)",
    description:
      "Press F2 repeatedly while renaming to cycle selection between stem, extension, and full name; multi-select opens Batch Rename",
    keyCombo: "F2",
    defaultCombo: "F2",
  },
  {
    id: "batch_rename",
    label: "Open Batch Rename Tool",
    description: "Open Regex, sequence numbering, and case transform batch rename modal",
    keyCombo: "Ctrl+Shift+R",
    defaultCombo: "Ctrl+Shift+R",
  },
  {
    id: "copy_selected",
    label: "Copy Selected Items",
    description: "Copy selected files or folders to the system and internal clipboard",
    keyCombo: "Ctrl+C",
    defaultCombo: "Ctrl+C",
  },
  {
    id: "cut_selected",
    label: "Cut Selected Items",
    description: "Cut selected files or folders for moving on paste",
    keyCombo: "Ctrl+X",
    defaultCombo: "Ctrl+X",
  },
  {
    id: "paste_items",
    label: "Paste Items (Background Queue)",
    description: "Copy or move clipboard items into the current directory via the async transfer queue",
    keyCombo: "Ctrl+V",
    defaultCombo: "Ctrl+V",
  },
  {
    id: "trash_selected",
    label: "Move to Trash",
    description: "Safely move selected items to the system Recycle Bin / Trash",
    keyCombo: "Delete",
    defaultCombo: "Delete",
  },
  {
    id: "delete_permanent",
    label: "Delete Permanently",
    description: "Bypass Trash and permanently delete selected items via the queue",
    keyCombo: "Shift+Delete",
    defaultCombo: "Shift+Delete",
  },
  {
    id: "new_tab",
    label: "New Tab",
    description: "Duplicate the active path into a new tab in the active pane",
    keyCombo: "Ctrl+T",
    defaultCombo: "Ctrl+T",
  },
  {
    id: "close_tab",
    label: "Close Active Tab",
    description: "Close the current tab (locked tabs are protected from closing)",
    keyCombo: "Ctrl+W",
    defaultCombo: "Ctrl+W",
  },
  {
    id: "lock_tab",
    label: "Lock / Unlock Active Tab",
    description: "Freeze tab path and protect it from accidental closing",
    keyCombo: "Ctrl+L",
    defaultCombo: "Ctrl+L",
  },
  {
    id: "refresh",
    label: "Refresh Directory (Bypass Cache)",
    description: "Bypass LRU cache and rescan the current directory from disk",
    keyCombo: "F5",
    defaultCombo: "F5",
  },
  {
    id: "new_folder",
    label: "Create New Folder",
    description: "Create a new folder in the current directory and enter inline rename",
    keyCombo: "Ctrl+Shift+N",
    defaultCombo: "Ctrl+Shift+N",
  },
  {
    id: "select_all",
    label: "Select All Items",
    description: "Select all visible files and folders in the current view",
    keyCombo: "Ctrl+A",
    defaultCombo: "Ctrl+A",
  },
  {
    id: "focus_search",
    label: "Focus Quick Filter",
    description: "Jump to the real-time filename filter input",
    keyCombo: "Ctrl+F",
    defaultCombo: "Ctrl+F",
  },
  {
    id: "go_up",
    label: "Go to Parent Directory",
    description: "Navigate up one level while preserving cursor position on the exited folder",
    keyCombo: "Backspace",
    defaultCombo: "Backspace",
  },
  {
    id: "toggle_queue",
    label: "Toggle Transfer Queue Drawer",
    description: "Show or hide the floating background transfer queue widget",
    keyCombo: "Ctrl+Q",
    defaultCombo: "Ctrl+Q",
  },
  {
    id: "toggle_sidebar",
    label: "Toggle Sidebar",
    description: "Show or hide the left navigation sidebar",
    keyCombo: "Ctrl+B",
    defaultCombo: "Ctrl+B",
  },
  {
    id: "toggle_hidden",
    label: "Toggle Hidden Files",
    description: "Show or hide dotfiles and OS-hidden files",
    keyCombo: "Ctrl+H",
    defaultCombo: "Ctrl+H",
  },
  {
    id: "open_terminal",
    label: "Open Terminal Here",
    description: "Launch the native OS terminal in the current directory",
    keyCombo: "Ctrl+`",
    defaultCombo: "Ctrl+`",
  },
  {
    id: "open_details",
    label: "Properties / Details",
    description: "Open properties, recursive folder stats, and checksum dialog",
    keyCombo: "Alt+Enter",
    defaultCombo: "Alt+Enter",
  },
];

function getBaseName(p: string): string {
  const sepIdx = p.indexOf("::");
  if (sepIdx > 0) {
    const inner = p
      .slice(sepIdx + 2)
      .replace(/\\/g, "/")
      .replace(/^\/+|\/+$/g, "");
    if (inner) {
      const innerParts = inner.split("/");
      return innerParts[innerParts.length - 1] || inner;
    }
    const archivePart = p.slice(0, sepIdx).replace(/\/+$/, "");
    const archiveParts = archivePart.split("/");
    return archiveParts[archiveParts.length - 1] || archivePart;
  }
  const cleaned = p.replace(/\/+$/, "");
  if (!cleaned) return "/";
  const parts = cleaned.split("/");
  return parts[parts.length - 1] || cleaned;
}

export const MAX_TAB_HISTORY = 50;

export function sanitizeTabHistory(
  history?: string[],
  historyIndex?: number,
  fallbackPath = "/"
): { history: string[]; historyIndex: number } {
  let list =
    Array.isArray(history) && history.length > 0 ? [...history] : [fallbackPath];
  let idx = typeof historyIndex === "number" ? historyIndex : list.length - 1;

  if (list.length > MAX_TAB_HISTORY) {
    const excess = list.length - MAX_TAB_HISTORY;
    list = list.slice(excess);
    idx = Math.max(0, idx - excess);
  }
  if (idx >= list.length) {
    idx = list.length - 1;
  }
  if (idx < 0) {
    idx = 0;
  }
  return { history: list, historyIndex: idx };
}

export function normalizeTabPath(p: string): string {
  if (!p) return "";
  let norm = p.trim().replace(/\\/g, "/");
  // Normalize Windows drive letter, e.g. "c:/" -> "C:/" or "d:" -> "D:/"
  if (/^[a-zA-Z]:/.test(norm)) {
    norm = norm[0].toUpperCase() + norm.slice(1);
    if (norm.length === 2) {
      norm += "/";
    }
  }
  // Remove redundant trailing slashes, but keep "/" or "C:/"
  if (norm.length > 3 && norm.endsWith("/")) {
    norm = norm.replace(/\/+$/, "");
  } else if (norm.length > 1 && !/^[a-zA-Z]:\/$/.test(norm) && norm.endsWith("/")) {
    norm = norm.replace(/\/+$/, "");
  }
  return norm;
}

export function createNewTab(path: string, color = "none"): TabItem {
  const normalized = normalizeTabPath(path);
  return {
    id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: getBaseName(normalized),
    path: normalized,
    history: [normalized],
    historyIndex: 0,
    color,
    locked: false,
    sortField: "name",
    sortDirection: "asc",
    viewMode: "details",
    filterQuery: "",
    selectedPaths: [],
    lastSelectedPath: null,
    pendingFocusPath: null,
  };
}

/**
 * 給定父目錄與子/後代目錄路徑，計算在該父目錄下對應的直接子目錄路徑
 * 例如:
 * parentPath: "D:/projects", descendantPath: "D:/projects/repo/src" -> "D:/projects/repo"
 * parentPath: "D:/projects", descendantPath: "D:/projects/repo" -> "D:/projects/repo"
 * 若 descendantPath 並非在 parentPath 底下或兩者相等，則回傳 null
 */
export function findDirectChildPath(
  parentPath: string,
  descendantPath: string
): string | null {
  const normParent = normalizeTabPath(parentPath);
  const normDesc = normalizeTabPath(descendantPath);
  if (!normParent || !normDesc) return null;

  const parentWithSlash = normParent.endsWith("/")
    ? normParent
    : normParent + "/";
  const normDescLower = normDesc.toLowerCase();
  const parentWithSlashLower = parentWithSlash.toLowerCase();

  if (!normDescLower.startsWith(parentWithSlashLower)) {
    return null;
  }

  const rest = normDesc.slice(parentWithSlash.length);
  const firstSlashIdx = rest.indexOf("/");
  const directChildSegment =
    firstSlashIdx === -1 ? rest : rest.slice(0, firstSlashIdx);
  if (!directChildSegment) return null;

  return parentWithSlash + directChildSegment;
}

interface PaneState {
  tabs: TabItem[];
  activeTabId: string;
}

export function createFactoryDefaultPanes(initialPath = "~"): Record<PaneId, PaneState> {
  const norm = initialPath.replace(/\\/g, "/");
  const leftTab = createNewTab(norm, "#3b82f6");
  const rightTab = createNewTab(norm, "#10b981");
  return {
    left: {
      tabs: [leftTab],
      activeTabId: leftTab.id,
    },
    right: {
      tabs: [rightTab],
      activeTabId: rightTab.id,
    },
  };
}

interface ClipboardData {
  mode: "copy" | "cut";
  paths: string[];
}

export interface PendingConflictPrompt {
  jobType: "copy" | "move";
  sources: string[];
  destination: string;
  conflicts: import("../types").TransferConflictItem[];
}

interface AppStoreState {
  language: AppLanguage;
  theme: ThemeMode;
  colorPreset: ColorPresetId;
  accentColor: AccentColor;
  activePane: PaneId;
  archiveInspector: ArchiveInspectorState | null;
  archivePasswords: Record<string, string>;
  checksumCache: Record<string, CachedFileChecksum>;
  activeChecksumTasks: Record<string, ActiveChecksumTask>;
  dismissedArchivePath: string | null;
  showHiddenFiles: boolean;
  showSidebar: boolean;
  showDriveBar: boolean;
  showQuickAccess: boolean;
  quickAccessCollapsed: boolean;
  sidebarWidth: number;
  sidebarBlocks: SidebarBlockConfig[];
  showPreviewPanel: boolean;
  previewPanelWidth: number;
  detailsColumnWidths: DetailsColumnWidths;
  detailsColumnOrder: DetailsColumnId[];
  maxPreviewSizeBytes: number;
  pluginsConfig: Record<string, boolean>;
  previewAllowedExtensions: string[];
  previewExcludedExtensions: string[];
  showQueueDrawer: boolean;
  conflictStrategy: ConflictStrategy;
  queueRetention: QueueRetentionPolicy;
  logFormat: LogFormat;
  logLevel: LogLevel;
  confirmDelete: boolean;
  pendingConflictPrompt: PendingConflictPrompt | null;
  pendingDeletePrompt: PendingDeletePrompt | null;
  bookmarks: BookmarkItem[];
  bookmarkGroups: BookmarkGroup[];
  fontSettings: FontSettings;
  keybindings: KeybindingItem[];
  panes: Record<PaneId, PaneState>;
  clipboard: ClipboardData | null;
  dragPayload: DragPayload | null;
  transferJobs: TransferJobSnapshot[];
  lastUndoRenamePairs: [string, string][];
  refreshVersion: number;

  // Actions
  setLanguage: (lang: AppLanguage) => void;
  setTheme: (theme: ThemeMode) => void;
  setColorPreset: (
    colorPreset: ColorPresetId,
    options?: { syncAccent?: boolean }
  ) => void;
  setAccentColor: (accentColor: AccentColor) => void;
  resetColorStyle: () => void;
  setActivePane: (pane: PaneId) => void;
  setShowHiddenFiles: (show: boolean) => void;
  setShowSidebar: (show: boolean) => void;
  setShowDriveBar: (show: boolean) => void;
  setShowQuickAccess: (show: boolean) => void;
  toggleQuickAccessCollapsed: () => void;
  setSidebarWidth: (width: number) => void;
  toggleSidebarBlockVisible: (id: SidebarBlockId) => void;
  toggleSidebarBlockCollapsed: (id: SidebarBlockId) => void;
  moveSidebarBlock: (id: SidebarBlockId, direction: "up" | "down") => void;
  reorderSidebarBlocks: (fromId: SidebarBlockId, toId: SidebarBlockId) => void;
  setSidebarBlockHeight: (id: SidebarBlockId, heightPx: number | null) => void;
  resetSidebarLayout: () => void;
  setShowPreviewPanel: (show: boolean) => void;
  setPreviewPanelWidth: (width: number) => void;
  setDetailsColumnWidth: (field: keyof DetailsColumnWidths, width: number) => void;
  resetDetailsColumnWidths: () => void;
  reorderDetailsColumns: (fromId: DetailsColumnId, toId: DetailsColumnId) => void;
  resetDetailsColumnOrder: () => void;
  setMaxPreviewSizeBytes: (bytes: number) => void;
  setPluginEnabled: (pluginId: string, enabled: boolean) => void;
  addPreviewAllowedExtension: (ext: string) => void;
  removePreviewAllowedExtension: (ext: string) => void;
  addPreviewExcludedExtension: (ext: string) => void;
  removePreviewExcludedExtension: (ext: string) => void;
  setPreviewAllowedExtensions: (exts: string[] | string) => void;
  setPreviewExcludedExtensions: (exts: string[] | string) => void;
  setShowQueueDrawer: (show: boolean) => void;
  setConflictStrategy: (strategy: ConflictStrategy) => void;
  updateQueueRetention: (partial: Partial<QueueRetentionPolicy>) => void;
  setLogFormat: (format: LogFormat) => void;
  setLogLevel: (level: LogLevel) => void;
  setConfirmDelete: (enabled: boolean) => void;
  setPendingConflictPrompt: (prompt: PendingConflictPrompt | null) => void;
  setPendingDeletePrompt: (prompt: PendingDeletePrompt | null) => void;
  updateFontSettings: (partial: Partial<FontSettings>) => void;
  updateKeybinding: (id: ShortcutActionId, newCombo: string) => void;
  resetKeybindings: () => void;
  resetAllSettings: () => void;
  resetToFactoryDefaults: (defaultPath?: string) => void;
  addBookmark: (label: string, path: string) => void;
  addBookmarks: (items: Array<{ label?: string; path: string }>) => number;
  removeBookmark: (path: string) => void;
  renameBookmark: (path: string, newLabel: string) => void;
  moveBookmarkToGroup: (path: string, groupId: string | null) => void;
  sortBookmarksAlphabetically: (direction?: BookmarkSortDirection) => void;
  sortBookmarkGroupAlphabetically: (groupId: string) => void;
  reorderBookmarks: (fromPath: string, toPath: string) => void;
  addBookmarkGroup: (name: string) => string;
  renameBookmarkGroup: (groupId: string, newName: string) => void;
  toggleBookmarkGroupCollapsed: (groupId: string) => void;
  deleteBookmarkGroup: (groupId: string) => void;
  reorderBookmarkGroups: (fromGroupId: string, toGroupId: string) => void;

  // Tab & Navigation actions
  initDefaultPaths: (defaultPath: string) => void;
  openArchiveInspector: (
    archivePath: string,
    options?: { auto?: boolean }
  ) => void;
  navigateArchiveInspector: (virtualPath: string) => void;
  selectArchiveEntry: (entryPath: string | null) => void;
  closeArchiveInspector: (options?: { rememberDismissal?: boolean }) => void;
  setArchivePassword: (archivePath: string, password: string) => void;
  clearArchivePassword: (archivePath: string) => void;
  computeFileChecksum: (
    path: string,
    algorithm: ChecksumAlgorithm,
    password?: string
  ) => Promise<FileChecksumResult | null>;
  updateChecksumProgress: (event: ChecksumProgressEvent) => void;
  cancelFileChecksum: (
    path: string,
    algorithm: ChecksumAlgorithm
  ) => Promise<void>;
  addTab: (pane: PaneId, path?: string, color?: string, forceNew?: boolean) => void;
  closeTab: (pane: PaneId, tabId: string) => void;
  closeOtherTabs: (pane: PaneId, keepTabId: string) => void;
  duplicateTab: (pane: PaneId, tabId: string) => void;
  setActiveTab: (pane: PaneId, tabId: string) => void;
  toggleTabLock: (pane: PaneId, tabId: string) => void;
  setTabColor: (pane: PaneId, tabId: string, color: string) => void;
  renameTabCustomTitle: (pane: PaneId, tabId: string, title: string) => void;
  reorderTabs: (pane: PaneId, fromIndex: number, toIndex: number) => void;
  navigateTab: (pane: PaneId, path: string, explicitFocusPath?: string | null) => void;
  clearPendingFocus: (pane: PaneId, tabId: string) => void;
  goBack: (pane: PaneId) => void;
  goForward: (pane: PaneId) => void;
  clearAllTabHistory: () => void;
  clearTabHistory: (pane: PaneId, tabId: string) => void;
  setTabSort: (pane: PaneId, field: SortField, direction?: SortDirection) => void;
  setTabViewMode: (pane: PaneId, mode: ViewMode) => void;
  setTabFilterQuery: (pane: PaneId, query: string) => void;
  setTabSelection: (pane: PaneId, selectedPaths: string[], lastSelectedPath?: string | null) => void;

  // Clipboard & Drag & Queue
  setClipboard: (data: ClipboardData | null) => void;
  setDragPayload: (payload: DragPayload | null) => void;
  setTransferJobs: (jobs: TransferJobSnapshot[]) => void;
  setLastUndoRenamePairs: (pairs: [string, string][]) => void;
  triggerRefresh: () => void;

  // Config Export / Import
  exportConfigJson: () => string;
  importConfigJson: (jsonString: string) => void;
}

export const useAppStore = create<AppStoreState>()((set, get) => ({
  language: "auto",
  theme: DEFAULT_THEME_MODE,
  colorPreset: DEFAULT_COLOR_PRESET,
  accentColor: DEFAULT_ACCENT_COLOR,
  activePane: "left",
  archiveInspector: null,
  archivePasswords: {},
  checksumCache: {},
  activeChecksumTasks: {},
  dismissedArchivePath: null,
  showHiddenFiles: false,
  showSidebar: true,
  showDriveBar: true,
  showQuickAccess: true,
  quickAccessCollapsed: false,
  sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  sidebarBlocks: createDefaultSidebarBlocks(),
  showPreviewPanel: true,
  previewPanelWidth: 360,
  detailsColumnWidths: { ...DEFAULT_DETAILS_COLUMN_WIDTHS },
  detailsColumnOrder: createDefaultDetailsColumnOrder(),
  maxPreviewSizeBytes: 5 * 1024 * 1024,
  pluginsConfig: {},
  previewAllowedExtensions: [],
  previewExcludedExtensions: [],
  showQueueDrawer: false,
  conflictStrategy: "ask",
  queueRetention: {
    keepHistory: true,
    retentionDays: 7,
    maxEvents: 50,
  },
  logFormat: "json",
  logLevel: "error",
  confirmDelete: true,
  pendingConflictPrompt: null,
  pendingDeletePrompt: null,
  bookmarks: [],
  bookmarkGroups: [],
  fontSettings: {
    fontFamily: AVAILABLE_FONTS[0].value,
    fontSizePx: 14,
    rowHeightPx: 34,
    uiFontSizePx: 14,
  },
  keybindings: DEFAULT_KEYBINDINGS,
  panes: createFactoryDefaultPanes(),
  clipboard: null,
  dragPayload: null,
  transferJobs: [],
  lastUndoRenamePairs: [],
  refreshVersion: 0,

  setLanguage: (lang) => {
    set({ language: lang });
    scheduleAutoSave();
  },
  setTheme: (theme) => {
    set({ theme: sanitizeThemeMode(theme) });
    scheduleAutoSave();
  },
  setColorPreset: (colorPreset, options) => {
    const safePreset = sanitizeColorPreset(colorPreset);
    const shouldSyncAccent = options?.syncAccent ?? true;
    if (shouldSyncAccent) {
      const presetDef = getColorPreset(safePreset);
      set({ colorPreset: safePreset, accentColor: presetDef.defaultAccent });
    } else {
      set({ colorPreset: safePreset });
    }
    scheduleAutoSave();
  },
  setAccentColor: (accentColor) => {
    set({ accentColor: sanitizeAccentColor(accentColor) });
    scheduleAutoSave();
  },
  resetColorStyle: () => {
    set({
      theme: DEFAULT_THEME_MODE,
      colorPreset: DEFAULT_COLOR_PRESET,
      accentColor: DEFAULT_ACCENT_COLOR,
    });
    scheduleAutoSave();
  },
  setActivePane: () => set({ activePane: "left" }),
      setShowHiddenFiles: (show) => set({ showHiddenFiles: show }),
      setShowSidebar: (show) => {
        set({ showSidebar: show });
        scheduleAutoSave();
      },
      setShowDriveBar: (show) => {
        set({ showDriveBar: show });
        scheduleAutoSave();
      },
      setShowQuickAccess: (show) => {
        set({ showQuickAccess: show });
        scheduleAutoSave();
      },
      toggleQuickAccessCollapsed: () => {
        set((state) => ({
          quickAccessCollapsed: !state.quickAccessCollapsed,
        }));
        scheduleAutoSave();
      },
      setSidebarWidth: (width) => {
        set({ sidebarWidth: clampSidebarWidth(width) });
        scheduleAutoSave();
      },
      toggleSidebarBlockVisible: (id) => {
        set((state) => ({
          sidebarBlocks: state.sidebarBlocks.map((block) =>
            block.id === id ? { ...block, visible: !block.visible } : block
          ),
        }));
        scheduleAutoSave();
      },
      toggleSidebarBlockCollapsed: (id) => {
        set((state) => ({
          sidebarBlocks: state.sidebarBlocks.map((block) =>
            block.id === id ? { ...block, collapsed: !block.collapsed } : block
          ),
        }));
        scheduleAutoSave();
      },
      moveSidebarBlock: (id, direction) => {
        set((state) => ({
          sidebarBlocks: moveSidebarBlockInList(state.sidebarBlocks, id, direction),
        }));
        scheduleAutoSave();
      },
      reorderSidebarBlocks: (fromId, toId) => {
        set((state) => ({
          sidebarBlocks: reorderSidebarBlocksInList(
            state.sidebarBlocks,
            fromId,
            toId
          ),
        }));
        scheduleAutoSave();
      },
      setSidebarBlockHeight: (id, heightPx) => {
        set((state) => ({
          sidebarBlocks: state.sidebarBlocks.map((block) =>
            block.id === id
              ? { ...block, heightPx: clampSidebarBlockHeight(heightPx) }
              : block
          ),
        }));
        scheduleAutoSave();
      },
      resetSidebarLayout: () => {
        set({
          showSidebar: true,
          sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
          sidebarBlocks: createDefaultSidebarBlocks(),
        });
        scheduleAutoSave();
      },
      setShowPreviewPanel: (show) => set({ showPreviewPanel: show }),
      setPreviewPanelWidth: (width) =>
        set({ previewPanelWidth: Math.max(260, Math.min(800, width)) }),
      setDetailsColumnWidth: (field, width) => {
        set((state) => ({
          detailsColumnWidths: {
            ...state.detailsColumnWidths,
            [field]: clampColumnWidth(field, width),
          },
        }));
        scheduleAutoSave();
      },
      resetDetailsColumnWidths: () => {
        set({ detailsColumnWidths: { ...DEFAULT_DETAILS_COLUMN_WIDTHS } });
        scheduleAutoSave();
      },
      reorderDetailsColumns: (fromId, toId) => {
        set((state) => ({
          detailsColumnOrder: reorderDetailsColumnsInList(
            state.detailsColumnOrder,
            fromId,
            toId
          ),
        }));
        scheduleAutoSave();
      },
      resetDetailsColumnOrder: () => {
        set({ detailsColumnOrder: createDefaultDetailsColumnOrder() });
        scheduleAutoSave();
      },
      setMaxPreviewSizeBytes: (bytes) =>
        set({ maxPreviewSizeBytes: Math.max(1024, bytes) }),
      setPluginEnabled: (pluginId, enabled) =>
        set((state) => ({
          pluginsConfig: { ...state.pluginsConfig, [pluginId]: enabled },
        })),
      addPreviewAllowedExtension: (ext) =>
        set((state) => {
          const norm = normalizeExtension(ext);
          if (!norm) return state;
          const nextAllowed = normalizeExtensionList([
            ...state.previewAllowedExtensions,
            norm,
          ]);
          const nextExcluded = state.previewExcludedExtensions.filter(
            (e) => e !== norm
          );
          return {
            previewAllowedExtensions: nextAllowed,
            previewExcludedExtensions: nextExcluded,
          };
        }),
      removePreviewAllowedExtension: (ext) =>
        set((state) => {
          const norm = normalizeExtension(ext);
          if (!norm) return state;
          return {
            previewAllowedExtensions: state.previewAllowedExtensions.filter(
              (e) => e !== norm
            ),
          };
        }),
      addPreviewExcludedExtension: (ext) =>
        set((state) => {
          const norm = normalizeExtension(ext);
          if (!norm) return state;
          const nextExcluded = normalizeExtensionList([
            ...state.previewExcludedExtensions,
            norm,
          ]);
          const nextAllowed = state.previewAllowedExtensions.filter(
            (e) => e !== norm
          );
          return {
            previewAllowedExtensions: nextAllowed,
            previewExcludedExtensions: nextExcluded,
          };
        }),
      removePreviewExcludedExtension: (ext) =>
        set((state) => {
          const norm = normalizeExtension(ext);
          if (!norm) return state;
          return {
            previewExcludedExtensions: state.previewExcludedExtensions.filter(
              (e) => e !== norm
            ),
          };
        }),
      setPreviewAllowedExtensions: (exts) =>
        set((state) => {
          const nextAllowed = normalizeExtensionList(exts);
          const allowedSet = new Set(nextAllowed);
          return {
            previewAllowedExtensions: nextAllowed,
            previewExcludedExtensions: state.previewExcludedExtensions.filter(
              (e) => !allowedSet.has(e)
            ),
          };
        }),
      setPreviewExcludedExtensions: (exts) =>
        set((state) => {
          const nextExcluded = normalizeExtensionList(exts);
          const excludedSet = new Set(nextExcluded);
          return {
            previewExcludedExtensions: nextExcluded,
            previewAllowedExtensions: state.previewAllowedExtensions.filter(
              (e) => !excludedSet.has(e)
            ),
          };
        }),
      setShowQueueDrawer: (show) => set({ showQueueDrawer: show }),
      setConflictStrategy: (strategy) => set({ conflictStrategy: strategy }),
      updateQueueRetention: (partial) =>
        set((state) => ({
          queueRetention: { ...state.queueRetention, ...partial },
        })),
      setLogFormat: (format) => set({ logFormat: format }),
      setLogLevel: (level) => set({ logLevel: level }),
      setConfirmDelete: (enabled) => set({ confirmDelete: enabled }),
      setPendingConflictPrompt: (prompt) =>
        set({ pendingConflictPrompt: prompt }),
      setPendingDeletePrompt: (prompt) =>
        set({ pendingDeletePrompt: prompt }),

      updateFontSettings: (partial) =>
        set((state) => {
          const next = { ...state.fontSettings, ...partial };
          if (partial.fontSizePx && !partial.rowHeightPx) {
            next.rowHeightPx = Math.max(28, Math.round(partial.fontSizePx * 2.35));
          }
          return { fontSettings: next };
        }),

      updateKeybinding: (id, newCombo) =>
        set((state) => ({
          keybindings: state.keybindings.map((kb) =>
            kb.id === id ? { ...kb, keyCombo: newCombo } : kb
          ),
        })),

      resetKeybindings: () => set({ keybindings: DEFAULT_KEYBINDINGS }),

      resetAllSettings: () =>
        set((state) => ({
          theme: DEFAULT_THEME_MODE,
          colorPreset: DEFAULT_COLOR_PRESET,
          accentColor: DEFAULT_ACCENT_COLOR,
          activePane: "left",
          archiveInspector: null,
          dismissedArchivePath: null,
          showHiddenFiles: false,
          showSidebar: true,
          sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
          sidebarBlocks: createDefaultSidebarBlocks(),
          showPreviewPanel: true,
          previewPanelWidth: 360,
          detailsColumnWidths: { ...DEFAULT_DETAILS_COLUMN_WIDTHS },
          detailsColumnOrder: createDefaultDetailsColumnOrder(),
          maxPreviewSizeBytes: 5 * 1024 * 1024,
          pluginsConfig: {},
          previewAllowedExtensions: [],
          previewExcludedExtensions: [],
          confirmDelete: true,
          pendingConflictPrompt: null,
          pendingDeletePrompt: null,
          conflictStrategy: "ask",
          queueRetention: {
            keepHistory: true,
            retentionDays: 7,
            maxEvents: 50,
          },
          logFormat: "json",
          bookmarks: [],
  bookmarkGroups: [],
          fontSettings: {
            fontFamily: AVAILABLE_FONTS[0].value,
            fontSizePx: 14,
            rowHeightPx: 34,
            uiFontSizePx: 14,
          },
          keybindings: DEFAULT_KEYBINDINGS,
          refreshVersion: state.refreshVersion + 1,
        })),

      resetToFactoryDefaults: (defaultPath?: string) => {
        const factoryPanes = createFactoryDefaultPanes(defaultPath || "~");
        if (typeof window !== "undefined" && window.localStorage) {
          try {
            window.localStorage.removeItem("rust_file_manager_settings_v1");
          } catch {}
        }
        set((state) => ({
          theme: DEFAULT_THEME_MODE,
          colorPreset: DEFAULT_COLOR_PRESET,
          accentColor: DEFAULT_ACCENT_COLOR,
          archiveInspector: null,
          dismissedArchivePath: null,
          showHiddenFiles: false,
          showSidebar: true,
          sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
          sidebarBlocks: createDefaultSidebarBlocks(),
          showPreviewPanel: true,
          previewPanelWidth: 360,
          detailsColumnWidths: { ...DEFAULT_DETAILS_COLUMN_WIDTHS },
          detailsColumnOrder: createDefaultDetailsColumnOrder(),
          maxPreviewSizeBytes: 5 * 1024 * 1024,
          pluginsConfig: {},
          previewAllowedExtensions: [],
          previewExcludedExtensions: [],
          showQueueDrawer: false,
          confirmDelete: true,
          pendingConflictPrompt: null,
          pendingDeletePrompt: null,
          conflictStrategy: "ask",
          queueRetention: {
            keepHistory: true,
            retentionDays: 7,
            maxEvents: 50,
          },
          logFormat: "json",
          logLevel: "error",
          bookmarks: [],
  bookmarkGroups: [],
          fontSettings: {
            fontFamily: AVAILABLE_FONTS[0].value,
            fontSizePx: 14,
            rowHeightPx: 34,
            uiFontSizePx: 14,
          },
          keybindings: DEFAULT_KEYBINDINGS,
          panes: factoryPanes,
          activePane: "left",
          clipboard: null,
          dragPayload: null,
          refreshVersion: state.refreshVersion + 1,
        }));
      },

      addBookmark: (label, path) => {
        set((state) => {
          const norm = normalizeTabPath(path);
          if (
            state.bookmarks.some(
              (b) =>
                normalizeTabPath(b.path).toLowerCase() === norm.toLowerCase()
            )
          ) {
            return state;
          }
          return {
            bookmarks: [
              ...state.bookmarks,
              { label: (label || getBaseName(norm)).trim(), path: norm },
            ],
          };
        });
        scheduleAutoSave();
      },

      addBookmarks: (items) => {
        let addedCount = 0;
        set((state) => {
          const existing = new Set(
            state.bookmarks.map((b) => normalizeTabPath(b.path).toLowerCase())
          );
          const newEntries: Array<{ label: string; path: string }> = [];

          for (const item of items) {
            const norm = normalizeTabPath(item.path);
            const lower = norm.toLowerCase();
            if (!norm || existing.has(lower)) continue;
            existing.add(lower);
            newEntries.push({
              label: (item.label || getBaseName(norm)).trim(),
              path: norm,
            });
            addedCount++;
          }

          if (newEntries.length === 0) return state;
          return {
            bookmarks: [...state.bookmarks, ...newEntries],
          };
        });
        if (addedCount > 0) {
          scheduleAutoSave();
        }
        return addedCount;
      },

      removeBookmark: (path) => {
        set((state) => {
          const norm = path.replace(/\\/g, "/");
          return {
            bookmarks: state.bookmarks.filter(
              (b) => b.path !== norm && b.path !== path
            ),
          };
        });
        scheduleAutoSave();
      },

      renameBookmark: (path, newLabel) => {
        const trimmed = newLabel.trim();
        if (!trimmed) return;
        const targetKey = normalizeBookmarkPathKey(path);
        let changed = false;
        set((state) => {
          const next = state.bookmarks.map((b) => {
            if (normalizeBookmarkPathKey(b.path) === targetKey && b.label !== trimmed) {
              changed = true;
              return { ...b, label: trimmed };
            }
            return b;
          });
          return changed ? { bookmarks: next } : state;
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      moveBookmarkToGroup: (path, groupId) => {
        let changed = false;
        set((state) => {
          const validGroupId =
            groupId && state.bookmarkGroups.some((g) => g.id === groupId)
              ? groupId
              : null;
          const next = moveBookmarkToGroupInList(
            state.bookmarks,
            path,
            validGroupId
          );
          if (next === state.bookmarks) return state;
          changed = true;
          return { bookmarks: next };
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      sortBookmarksAlphabetically: (direction) => {
        set((state) => {
          if (state.bookmarks.length <= 1) return state;
          const next = direction
            ? sortBookmarksList(state.bookmarks, direction)
            : toggleBookmarksSortOrder(state.bookmarks);
          return {
            bookmarks: next,
          };
        });
        scheduleAutoSave();
      },

      sortBookmarkGroupAlphabetically: (groupId) => {
        let changed = false;
        set((state) => {
          const next = sortBookmarkGroupList(state.bookmarks, groupId);
          if (next === state.bookmarks) return state;
          changed = true;
          return { bookmarks: next };
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      reorderBookmarks: (fromPath, toPath) => {
        let changed = false;
        set((state) => {
          const next = reorderBookmarksInList(
            state.bookmarks,
            fromPath,
            toPath
          );
          if (next === state.bookmarks) return state;
          changed = true;
          return { bookmarks: next };
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      addBookmarkGroup: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return "";
        const id = `bmg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        set((state) => ({
          bookmarkGroups: [
            ...state.bookmarkGroups,
            { id, name: trimmed, collapsed: false },
          ],
        }));
        scheduleAutoSave();
        return id;
      },

      renameBookmarkGroup: (groupId, newName) => {
        const trimmed = newName.trim();
        if (!trimmed) return;
        let changed = false;
        set((state) => {
          const next = state.bookmarkGroups.map((g) => {
            if (g.id === groupId && g.name !== trimmed) {
              changed = true;
              return { ...g, name: trimmed };
            }
            return g;
          });
          return changed ? { bookmarkGroups: next } : state;
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      toggleBookmarkGroupCollapsed: (groupId) => {
        set((state) => ({
          bookmarkGroups: state.bookmarkGroups.map((g) =>
            g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
          ),
        }));
        scheduleAutoSave();
      },

      deleteBookmarkGroup: (groupId) => {
        let existed = false;
        set((state) => {
          const nextGroups = state.bookmarkGroups.filter((g) => {
            if (g.id === groupId) {
              existed = true;
              return false;
            }
            return true;
          });
          if (!existed) return state;
          const nextBookmarks = state.bookmarks.map((b) =>
            b.groupId === groupId ? { label: b.label, path: b.path } : b
          );
          return {
            bookmarkGroups: nextGroups,
            bookmarks: nextBookmarks,
          };
        });
        if (existed) {
          scheduleAutoSave();
        }
      },

      reorderBookmarkGroups: (fromGroupId, toGroupId) => {
        let changed = false;
        set((state) => {
          const next = reorderBookmarkGroupsInList(
            state.bookmarkGroups,
            fromGroupId,
            toGroupId
          );
          if (next === state.bookmarkGroups) return state;
          changed = true;
          return { bookmarkGroups: next };
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      initDefaultPaths: (defaultPath) =>
        set((state) => {
          const norm = defaultPath.replace(/\\/g, "/");
          const updatePane = (p: PaneState): PaneState => ({
            ...p,
            tabs: p.tabs.map((t) =>
              !t.path || t.path === "." || t.path === "~"
                ? {
                    ...t,
                    path: norm,
                    title: getBaseName(norm),
                    history: [norm],
                    historyIndex: 0,
                  }
                : t
            ),
          });
          return {
            panes: {
              left: updatePane(state.panes.left),
              right: updatePane(state.panes.right),
            },
          };
        }),

      openArchiveInspector: (archivePath, options) =>
        set((state) => {
          const rawNormalized = normalizeTabPath(archivePath);
          if (!rawNormalized) return state;
          const sepIdx = rawNormalized.indexOf("::");
          const cleanArchive =
            sepIdx > 0 ? rawNormalized.slice(0, sepIdx) : rawNormalized;
          const isAuto = Boolean(options?.auto);
          if (
            isAuto &&
            state.dismissedArchivePath &&
            state.dismissedArchivePath.toLowerCase() ===
              cleanArchive.toLowerCase()
          ) {
            return state;
          }
          if (
            state.archiveInspector &&
            state.archiveInspector.archivePath.toLowerCase() ===
              cleanArchive.toLowerCase()
          ) {
            return {
              dismissedArchivePath: null,
            };
          }
          return {
            archiveInspector: {
              archivePath: cleanArchive,
              currentPath: `${cleanArchive}::`,
              selectedEntryPath: null,
            },
            dismissedArchivePath: null,
          };
        }),

      navigateArchiveInspector: (virtualPath) =>
        set((state) => {
          if (!state.archiveInspector) return state;
          const normalized = normalizeTabPath(virtualPath);
          if (!normalized) return state;
          return {
            archiveInspector: {
              ...state.archiveInspector,
              currentPath: normalized,
              selectedEntryPath: null,
            },
          };
        }),

      selectArchiveEntry: (entryPath) =>
        set((state) => {
          if (!state.archiveInspector) return state;
          return {
            archiveInspector: {
              ...state.archiveInspector,
              selectedEntryPath: entryPath,
            },
          };
        }),

      closeArchiveInspector: (options) =>
        set((state) => {
          const rememberDismissal = options?.rememberDismissal ?? true;
          return {
            archiveInspector: null,
            dismissedArchivePath:
              rememberDismissal && state.archiveInspector
                ? state.archiveInspector.archivePath
                : null,
          };
        }),

      setArchivePassword: (archivePath, password) =>
        set((state) => {
          const key = archivePath.replace(/\\/g, "/").trim().toLowerCase();
          return {
            archivePasswords: {
              ...state.archivePasswords,
              [key]: password,
            },
          };
        }),

      clearArchivePassword: (archivePath) =>
        set((state) => {
          const key = archivePath.replace(/\\/g, "/").trim().toLowerCase();
          if (!(key in state.archivePasswords)) return state;
          const next = { ...state.archivePasswords };
          delete next[key];
          return { archivePasswords: next };
        }),

      computeFileChecksum: async (path, algorithm, password) => {
        const taskKey = makeChecksumTaskKey(path, algorithm);
        const existingTask = get().activeChecksumTasks[taskKey];
        if (existingTask) {
          return null;
        }
        const taskId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

        set((state) => ({
          activeChecksumTasks: {
            ...state.activeChecksumTasks,
            [taskKey]: {
              taskId,
              path,
              algorithm,
              processedBytes: 0,
              totalBytes: 0,
              percent: 0,
            },
          },
        }));

        try {
          const res = await apiComputeChecksum(path, algorithm, taskId, password);
          set((state) => {
            const nextTasks = { ...state.activeChecksumTasks };
            if (nextTasks[taskKey]?.taskId === taskId) {
              delete nextTasks[taskKey];
            }
            if (res.cancelled || !res.digest) {
              return { activeChecksumTasks: nextTasks };
            }
            const cacheKey = normalizeChecksumCacheKey(path);
            const prev = state.checksumCache[cacheKey];
            const isSameFile =
              prev &&
              prev.size === res.size &&
              (prev.modifiedMs === 0 ||
                res.modifiedMs === 0 ||
                prev.modifiedMs === res.modifiedMs);
            const nextEntry: CachedFileChecksum = isSameFile
              ? {
                  ...prev,
                  size: res.size,
                  modifiedMs: res.modifiedMs || prev.modifiedMs,
                  [algorithm]: {
                    digest: res.digest,
                    elapsedMs: res.elapsedMs,
                  },
                }
              : {
                  path: res.path,
                  size: res.size,
                  modifiedMs: res.modifiedMs,
                  [algorithm]: {
                    digest: res.digest,
                    elapsedMs: res.elapsedMs,
                  },
                };
            return {
              activeChecksumTasks: nextTasks,
              checksumCache: {
                ...state.checksumCache,
                [cacheKey]: nextEntry,
              },
            };
          });
          return res;
        } catch (err) {
          set((state) => {
            const nextTasks = { ...state.activeChecksumTasks };
            if (nextTasks[taskKey]?.taskId === taskId) {
              delete nextTasks[taskKey];
            }
            return { activeChecksumTasks: nextTasks };
          });
          throw err;
        }
      },

      updateChecksumProgress: (event) =>
        set((state) => {
          const taskKey = makeChecksumTaskKey(event.path, event.algorithm);
          const current = state.activeChecksumTasks[taskKey];
          if (!current || current.taskId !== event.taskId) {
            return state;
          }
          return {
            activeChecksumTasks: {
              ...state.activeChecksumTasks,
              [taskKey]: {
                ...current,
                processedBytes: event.processedBytes,
                totalBytes: event.totalBytes,
                percent: event.percent,
              },
            },
          };
        }),

      cancelFileChecksum: async (path, algorithm) => {
        const taskKey = makeChecksumTaskKey(path, algorithm);
        const current = get().activeChecksumTasks[taskKey];
        if (!current) return;
        set((state) => {
          const nextTasks = { ...state.activeChecksumTasks };
          if (nextTasks[taskKey]?.taskId === current.taskId) {
            delete nextTasks[taskKey];
          }
          return { activeChecksumTasks: nextTasks };
        });
        await apiCancelChecksum(current.taskId);
      },

      addTab: (pane, path, color = "none", forceNew = false) =>
        set((state) => {
          const paneState = state.panes[pane];
          const currentActive =
            paneState.tabs.find((t) => t.id === paneState.activeTabId) ||
            paneState.tabs[0];

          // 若顯式指定目標路徑且未要求強制開新分頁，先檢查是否已有相同路徑的分頁存在（路徑去重）
          if (path && !forceNew) {
            const normalized = normalizeTabPath(path);
            const existingTab = paneState.tabs.find(
              (t) =>
                normalizeTabPath(t.path).toLowerCase() ===
                normalized.toLowerCase()
            );
            if (existingTab) {
              return {
                activePane: "left",
                archiveInspector: null,
                dismissedArchivePath: null,
                panes: {
                  ...state.panes,
                  [pane]: {
                    ...paneState,
                    activeTabId: existingTab.id,
                  },
                },
              };
            }
            const newTab = createNewTab(normalized, color);
            return {
              activePane: "left",
              archiveInspector: null,
              dismissedArchivePath: null,
              panes: {
                ...state.panes,
                [pane]: {
                  tabs: [...paneState.tabs, newTab],
                  activeTabId: newTab.id,
                },
              },
            };
          }

          const targetPath = path
            ? normalizeTabPath(path)
            : currentActive?.path || "D:/";
          const newTab = createNewTab(targetPath, color);
          return {
            activePane: "left",
            archiveInspector: null,
            dismissedArchivePath: null,
            panes: {
              ...state.panes,
              [pane]: {
                tabs: [...paneState.tabs, newTab],
                activeTabId: newTab.id,
              },
            },
          };
        }),

      closeTab: (pane, tabId) =>
        set((state) => {
          const paneState = state.panes[pane];
          const target = paneState.tabs.find((t) => t.id === tabId);
          // 已鎖定分頁禁止關閉！
          if (!target || target.locked) return state;
          if (paneState.tabs.length <= 1) return state;

          const idx = paneState.tabs.findIndex((t) => t.id === tabId);
          const remaining = paneState.tabs.filter((t) => t.id !== tabId);
          let nextActiveId = paneState.activeTabId;
          if (paneState.activeTabId === tabId) {
            const nextIdx = Math.min(idx, remaining.length - 1);
            nextActiveId = remaining[nextIdx].id;
          }
          return {
            panes: {
              ...state.panes,
              [pane]: {
                tabs: remaining,
                activeTabId: nextActiveId,
              },
            },
          };
        }),

      closeOtherTabs: (pane, keepTabId) =>
        set((state) => {
          const paneState = state.panes[pane];
          const remaining = paneState.tabs.filter(
            (t) => t.id === keepTabId || t.locked
          );
          return {
            panes: {
              ...state.panes,
              [pane]: {
                tabs: remaining,
                activeTabId: keepTabId,
              },
            },
          };
        }),

      duplicateTab: (pane, tabId) =>
        set((state) => {
          const paneState = state.panes[pane];
          const src = paneState.tabs.find((t) => t.id === tabId);
          if (!src) return state;
          const dup = createNewTab(src.path, src.color);
          dup.sortField = src.sortField;
          dup.sortDirection = src.sortDirection;
          dup.viewMode = src.viewMode;
          return {
            panes: {
              ...state.panes,
              [pane]: {
                tabs: [...paneState.tabs, dup],
                activeTabId: dup.id,
              },
            },
          };
        }),

      setActiveTab: (pane, tabId) =>
        set((state) => ({
          activePane: "left",
          archiveInspector: null,
          dismissedArchivePath: null,
          panes: {
            ...state.panes,
            [pane]: {
              ...state.panes[pane],
              activeTabId: tabId,
            },
          },
        })),

      toggleTabLock: (pane, tabId) =>
        set((state) => ({
          panes: {
            ...state.panes,
            [pane]: {
              ...state.panes[pane],
              tabs: state.panes[pane].tabs.map((t) =>
                t.id === tabId ? { ...t, locked: !t.locked } : t
              ),
            },
          },
        })),

      setTabColor: (pane, tabId, color) =>
        set((state) => ({
          panes: {
            ...state.panes,
            [pane]: {
              ...state.panes[pane],
              tabs: state.panes[pane].tabs.map((t) =>
                t.id === tabId ? { ...t, color } : t
              ),
            },
          },
        })),

      renameTabCustomTitle: (pane, tabId, title) =>
        set((state) => ({
          panes: {
            ...state.panes,
            [pane]: {
              ...state.panes[pane],
              tabs: state.panes[pane].tabs.map((t) =>
                t.id === tabId ? { ...t, title: title.trim() || getBaseName(t.path) } : t
              ),
            },
          },
        })),

      reorderTabs: (pane, fromIndex, toIndex) => {
        let changed = false;
        set((state) => {
          const tabs = [...state.panes[pane].tabs];
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= tabs.length ||
            toIndex >= tabs.length ||
            fromIndex === toIndex
          ) {
            return state;
          }
          const [moved] = tabs.splice(fromIndex, 1);
          tabs.splice(toIndex, 0, moved);
          changed = true;
          return {
            panes: {
              ...state.panes,
              [pane]: {
                ...state.panes[pane],
                tabs,
              },
            },
          };
        });
        if (changed) {
          scheduleAutoSave();
        }
      },

      navigateTab: (pane, rawPath, explicitFocusPath) =>
        set((state) => {
          const path = normalizeTabPath(rawPath);
          if (!path) return state;

          const paneState = state.panes[pane];
          const currentActive =
            paneState.tabs.find((t) => t.id === paneState.activeTabId) ||
            paneState.tabs[0];

          // 計算回到上一層或祖先目錄時應聚焦的直接子目錄
          const targetFocusPath =
            explicitFocusPath !== undefined
              ? explicitFocusPath
              : currentActive
              ? findDirectChildPath(path, currentActive.path)
              : null;

          // 1. 若目前分頁已鎖定：路徑固定不動！導航至其他路徑時自動開新分頁，並進行路徑去重
          if (currentActive?.locked) {
            // 若目標路徑與已鎖定分頁相同，保持在目前鎖定分頁
            if (
              normalizeTabPath(currentActive.path).toLowerCase() ===
              path.toLowerCase()
            ) {
              return {
                activePane: "left",
                archiveInspector: null,
                dismissedArchivePath: null,
              };
            }

            // 檢查該面板是否已有相同路徑的分頁（避免產生大量相同路徑的分頁）
            const existingTab = paneState.tabs.find(
              (t) =>
                normalizeTabPath(t.path).toLowerCase() === path.toLowerCase()
            );

            if (existingTab) {
              // 直接切換至該既有分頁
              return {
                activePane: "left",
                archiveInspector: null,
                dismissedArchivePath: null,
                panes: {
                  ...state.panes,
                  [pane]: {
                    ...paneState,
                    activeTabId: existingTab.id,
                    tabs: paneState.tabs.map((t) =>
                      t.id === existingTab.id
                        ? { ...t, pendingFocusPath: targetFocusPath }
                        : t
                    ),
                  },
                },
              };
            }

            // 無既有分頁，自動建立新分頁並緊鄰插入於目前鎖定分頁後方
            const inheritedColor =
              currentActive.color && currentActive.color !== "none"
                ? currentActive.color
                : "none";
            const newTab = createNewTab(path, inheritedColor);
            newTab.pendingFocusPath = targetFocusPath;
            const currentIdx = paneState.tabs.findIndex(
              (t) => t.id === currentActive.id
            );
            const nextTabs = [...paneState.tabs];
            if (currentIdx !== -1) {
              nextTabs.splice(currentIdx + 1, 0, newTab);
            } else {
              nextTabs.push(newTab);
            }

            return {
              activePane: "left",
              archiveInspector: null,
              dismissedArchivePath: null,
              panes: {
                ...state.panes,
                [pane]: {
                  ...paneState,
                  tabs: nextTabs,
                  activeTabId: newTab.id,
                },
              },
            };
          }

          // 2. 若目前分頁未鎖定：
          // 檢查該面板是否有其他分頁已在此路徑（避免分頁路徑重複）
          const otherTabWithSamePath = paneState.tabs.find(
            (t) =>
              t.id !== currentActive?.id &&
              normalizeTabPath(t.path).toLowerCase() === path.toLowerCase()
          );

          if (otherTabWithSamePath) {
            // 切換至已開啟該路徑之分頁
            return {
              activePane: "left",
              archiveInspector: null,
              dismissedArchivePath: null,
              panes: {
                ...state.panes,
                [pane]: {
                  ...paneState,
                  activeTabId: otherTabWithSamePath.id,
                  tabs: paneState.tabs.map((t) =>
                    t.id === otherTabWithSamePath.id
                      ? { ...t, pendingFocusPath: targetFocusPath }
                      : t
                  ),
                },
              },
            };
          }

          // 未鎖定分頁在原地正常導覽
          return {
            activePane: "left",
            archiveInspector: null,
            dismissedArchivePath: null,
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) => {
                  if (t.id !== paneState.activeTabId) return t;
                  const slicedHistory = t.history.slice(0, t.historyIndex + 1);
                  let nextHistory =
                    slicedHistory[slicedHistory.length - 1] === path
                      ? slicedHistory
                      : [...slicedHistory, path];
                  let nextIndex = nextHistory.length - 1;
                  if (nextHistory.length > MAX_TAB_HISTORY) {
                    const excess = nextHistory.length - MAX_TAB_HISTORY;
                    nextHistory = nextHistory.slice(excess);
                    nextIndex = Math.max(0, nextIndex - excess);
                  }
                  return {
                    ...t,
                    path,
                    title: getBaseName(path),
                    history: nextHistory,
                    historyIndex: nextIndex,
                    filterQuery: "",
                    selectedPaths: [],
                    lastSelectedPath: null,
                    pendingFocusPath: targetFocusPath,
                  };
                }),
              },
            },
          };
        }),

      clearPendingFocus: (pane, tabId) =>
        set((state) => ({
          panes: {
            ...state.panes,
            [pane]: {
              ...state.panes[pane],
              tabs: state.panes[pane].tabs.map((t) =>
                t.id === tabId ? { ...t, pendingFocusPath: null } : t
              ),
            },
          },
        })),

      goBack: (pane) =>
        set((state) => {
          const paneState = state.panes[pane];
          const activeTab = paneState.tabs.find(
            (t) => t.id === paneState.activeTabId
          );
          // 若目前分頁已鎖定，路徑固定不動，不允許歷史導航
          if (!activeTab || activeTab.locked || activeTab.historyIndex <= 0)
            return state;
          const nextIndex = activeTab.historyIndex - 1;
          const nextPath = activeTab.history[nextIndex];
          const pendingFocus = findDirectChildPath(nextPath, activeTab.path);
          return {
            archiveInspector: null,
            dismissedArchivePath: null,
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) => {
                  if (t.id !== activeTab.id) return t;
                  return {
                    ...t,
                    path: nextPath,
                    title: getBaseName(nextPath),
                    historyIndex: nextIndex,
                    filterQuery: "",
                    selectedPaths: [],
                    lastSelectedPath: null,
                    pendingFocusPath: pendingFocus,
                  };
                }),
              },
            },
          };
        }),

      goForward: (pane) =>
        set((state) => {
          const paneState = state.panes[pane];
          const activeTab = paneState.tabs.find(
            (t) => t.id === paneState.activeTabId
          );
          // 若目前分頁已鎖定，路徑固定不動，不允許歷史導航
          if (
            !activeTab ||
            activeTab.locked ||
            activeTab.historyIndex >= activeTab.history.length - 1
          )
            return state;
          const nextIndex = activeTab.historyIndex + 1;
          const nextPath = activeTab.history[nextIndex];
          return {
            archiveInspector: null,
            dismissedArchivePath: null,
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) => {
                  if (t.id !== activeTab.id) return t;
                  return {
                    ...t,
                    path: nextPath,
                    title: getBaseName(nextPath),
                    historyIndex: nextIndex,
                    filterQuery: "",
                    selectedPaths: [],
                    lastSelectedPath: null,
                    pendingFocusPath: null,
                  };
                }),
              },
            },
          };
        }),

      clearAllTabHistory: () =>
        set((state) => {
          const cleanPane = (paneState: PaneState): PaneState => ({
            ...paneState,
            tabs: paneState.tabs.map((t) => ({
              ...t,
              history: [t.path],
              historyIndex: 0,
            })),
          });
          return {
            panes: {
              left: cleanPane(state.panes.left),
              right: cleanPane(state.panes.right),
            },
            refreshVersion: state.refreshVersion + 1,
          };
        }),

      clearTabHistory: (pane, tabId) =>
        set((state) => {
          const paneState = state.panes[pane];
          return {
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) =>
                  t.id === tabId
                    ? { ...t, history: [t.path], historyIndex: 0 }
                    : t
                ),
              },
            },
            refreshVersion: state.refreshVersion + 1,
          };
        }),

      setTabSort: (pane, field, direction) =>
        set((state) => {
          const paneState = state.panes[pane];
          return {
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) => {
                  if (t.id !== paneState.activeTabId) return t;
                  const nextDir: SortDirection =
                    direction ||
                    (t.sortField === field && t.sortDirection === "asc"
                      ? "desc"
                      : "asc");
                  return {
                    ...t,
                    sortField: field,
                    sortDirection: nextDir,
                  };
                }),
              },
            },
          };
        }),

      setTabViewMode: (pane, mode) =>
        set((state) => {
          const paneState = state.panes[pane];
          return {
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) =>
                  t.id === paneState.activeTabId ? { ...t, viewMode: mode } : t
                ),
              },
            },
          };
        }),

      setTabFilterQuery: (pane, query) =>
        set((state) => {
          const paneState = state.panes[pane];
          return {
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) =>
                  t.id === paneState.activeTabId ? { ...t, filterQuery: query } : t
                ),
              },
            },
          };
        }),

      setTabSelection: (pane, selectedPaths, lastSelectedPath = null) =>
        set((state) => {
          const paneState = state.panes[pane];
          const normalizedSelected = new Set(
            selectedPaths.map((p) => normalizeTabPath(p).toLowerCase())
          );
          const nextArchiveInspector =
            state.archiveInspector &&
            normalizedSelected.has(
              state.archiveInspector.archivePath.toLowerCase()
            )
              ? state.archiveInspector
              : null;
          const nextDismissedArchivePath =
            state.dismissedArchivePath &&
            normalizedSelected.has(state.dismissedArchivePath.toLowerCase())
              ? state.dismissedArchivePath
              : null;
          return {
            activePane: "left",
            archiveInspector: nextArchiveInspector,
            dismissedArchivePath: nextDismissedArchivePath,
            panes: {
              ...state.panes,
              [pane]: {
                ...paneState,
                tabs: paneState.tabs.map((t) =>
                  t.id === paneState.activeTabId
                    ? {
                        ...t,
                        selectedPaths,
                        lastSelectedPath:
                          lastSelectedPath !== undefined
                            ? lastSelectedPath
                            : t.lastSelectedPath,
                      }
                    : t
                ),
              },
            },
          };
        }),

      setClipboard: (data) => set({ clipboard: data }),
      setDragPayload: (payload) => set({ dragPayload: payload }),
      setTransferJobs: (jobs) => set({ transferJobs: jobs }),
      setLastUndoRenamePairs: (pairs) => set({ lastUndoRenamePairs: pairs }),
      triggerRefresh: () =>
        set((state) => ({ refreshVersion: state.refreshVersion + 1 })),

      exportConfigJson: () => {
        const state = get();
        const payload = {
          app: "rust-file-manager",
          schemaVersion: CURRENT_CONFIG_SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          settings: {
            language: state.language,
            theme: state.theme,
            colorPreset: state.colorPreset,
            accentColor: state.accentColor,
            showHiddenFiles: state.showHiddenFiles,
            showSidebar: state.showSidebar,
            showDriveBar: state.showDriveBar,
            showQuickAccess: state.showQuickAccess,
            quickAccessCollapsed: state.quickAccessCollapsed,
            sidebarWidth: state.sidebarWidth,
            sidebarBlocks: state.sidebarBlocks,
            showPreviewPanel: state.showPreviewPanel,
            previewPanelWidth: state.previewPanelWidth,
            detailsColumnWidths: state.detailsColumnWidths,
            detailsColumnOrder: state.detailsColumnOrder,
            maxPreviewSizeBytes: state.maxPreviewSizeBytes,
            pluginsConfig: state.pluginsConfig,
            previewAllowedExtensions: state.previewAllowedExtensions,
            previewExcludedExtensions: state.previewExcludedExtensions,
            confirmDelete: state.confirmDelete,
            conflictStrategy: state.conflictStrategy,
            queueRetention: state.queueRetention,
            logFormat: state.logFormat,
            logLevel: state.logLevel,
            bookmarks: state.bookmarks,
            bookmarkGroups: state.bookmarkGroups,
            fontSettings: state.fontSettings,
            keybindings: state.keybindings,
            panes: state.panes,
          },
        };
        return JSON.stringify(payload, null, 2);
      },

      importConfigJson: (jsonString) => {
        const parsed = JSON.parse(jsonString);
        const cfg = parsed?.settings ? parsed.settings : parsed;
        if (!cfg || typeof cfg !== "object") {
          throw new Error("Invalid settings file format: missing settings object");
        }

        const rawSchemaVersion =
          typeof parsed?.schemaVersion === "number" && Number.isFinite(parsed.schemaVersion)
            ? parsed.schemaVersion
            : 1;
        const sanitizedImportedPluginsConfig: Record<string, boolean> = {};
        if (cfg.pluginsConfig && typeof cfg.pluginsConfig === "object") {
          for (const [k, v] of Object.entries(
            cfg.pluginsConfig as Record<string, unknown>
          )) {
            if (typeof v === "boolean") {
              sanitizedImportedPluginsConfig[k] = v;
            }
          }
        }
        const migratedPluginsConfig = migratePluginsConfigForSchema(
          sanitizedImportedPluginsConfig,
          rawSchemaVersion
        );

        // 快速鍵版本升級與健全處理
        let importedKeybindings = DEFAULT_KEYBINDINGS;
        if (Array.isArray(cfg.keybindings)) {
          importedKeybindings = DEFAULT_KEYBINDINGS.map((defKb) => {
            const saved = cfg.keybindings.find((k: KeybindingItem) => k.id === defKb.id);
            if (!saved) return defKb;
            const nextCombo =
              defKb.id === "toggle_queue" && saved.keyCombo === "F3"
                ? "Ctrl+Q"
                : saved.keyCombo;
            return { ...defKb, keyCombo: nextCombo };
          });
        }

        // 匯入書籤群組與書籤設定（驗證有效結構、向下相容舊設定並清除孤立 groupId）
        const importedBookmarkGroups = sanitizeBookmarkGroups(
          cfg.bookmarkGroups
        );
        const validBookmarkGroupIds = new Set(
          importedBookmarkGroups.map((g) => g.id)
        );
        const importedBookmarks = sanitizeBookmarks(
          cfg.bookmarks,
          validBookmarkGroupIds
        );

        // 分頁健全保護：若 cfg 沒有完整 panes，則使用純淨的工廠預設分頁，杜絕繼承歷史幽靈
        const sanitizeTabs = (tabs?: TabItem[]): TabItem[] | undefined => {
          if (!Array.isArray(tabs) || tabs.length === 0) return undefined;
          return tabs.map((t) => {
            const { history, historyIndex } = sanitizeTabHistory(
              t.history,
              t.historyIndex,
              t.path
            );
            return {
              ...t,
              viewMode: sanitizeViewMode(t.viewMode),
              history,
              historyIndex,
            };
          });
        };

        const resolvedPanes: Record<PaneId, PaneState> =
          cfg.panes && cfg.panes.left && cfg.panes.right
            ? {
                left: {
                  ...cfg.panes.left,
                  tabs:
                    sanitizeTabs(cfg.panes.left.tabs) ||
                    createFactoryDefaultPanes().left.tabs,
                  activeTabId:
                    cfg.panes.left.activeTabId ||
                    cfg.panes.left.tabs?.[0]?.id ||
                    "tab_left_default",
                },
                right: {
                  ...cfg.panes.right,
                  tabs:
                    sanitizeTabs(cfg.panes.right.tabs) ||
                    createFactoryDefaultPanes().right.tabs,
                  activeTabId:
                    cfg.panes.right.activeTabId ||
                    cfg.panes.right.tabs?.[0]?.id ||
                    "tab_right_default",
                },
              }
            : createFactoryDefaultPanes();

        set((state) => ({
          language:
            cfg.language === "zh-TW" || cfg.language === "en" || cfg.language === "auto"
              ? cfg.language
              : state.language,
          theme: sanitizeThemeMode(cfg.theme, state.theme),
          colorPreset: sanitizeColorPreset(cfg.colorPreset, state.colorPreset),
          accentColor: sanitizeAccentColor(cfg.accentColor, state.accentColor),
          activePane: "left",
          archiveInspector: null,
          dismissedArchivePath: null,
          showHiddenFiles:
            typeof cfg.showHiddenFiles === "boolean"
              ? cfg.showHiddenFiles
              : state.showHiddenFiles,
          showSidebar:
            typeof cfg.showSidebar === "boolean"
              ? cfg.showSidebar
              : state.showSidebar,
          showDriveBar:
            typeof cfg.showDriveBar === "boolean"
              ? cfg.showDriveBar
              : state.showDriveBar,
          showQuickAccess:
            typeof cfg.showQuickAccess === "boolean"
              ? cfg.showQuickAccess
              : Array.isArray(cfg.sidebarBlocks)
              ? sanitizeSidebarBlocks(cfg.sidebarBlocks).find(
                  (b) => b.id === "quickAccess"
                )?.visible ?? state.showQuickAccess
              : state.showQuickAccess,
          quickAccessCollapsed:
            typeof cfg.quickAccessCollapsed === "boolean"
              ? cfg.quickAccessCollapsed
              : Array.isArray(cfg.sidebarBlocks)
              ? sanitizeSidebarBlocks(cfg.sidebarBlocks).find(
                  (b) => b.id === "quickAccess"
                )?.collapsed ?? state.quickAccessCollapsed
              : state.quickAccessCollapsed,
          sidebarWidth: sanitizeSidebarWidth(cfg.sidebarWidth, state.sidebarWidth),
          sidebarBlocks: Array.isArray(cfg.sidebarBlocks)
            ? sanitizeSidebarBlocks(cfg.sidebarBlocks)
            : state.sidebarBlocks,
          showPreviewPanel:
            typeof cfg.showPreviewPanel === "boolean"
              ? cfg.showPreviewPanel
              : state.showPreviewPanel,
          previewPanelWidth:
            typeof cfg.previewPanelWidth === "number" &&
            cfg.previewPanelWidth >= 260 &&
            cfg.previewPanelWidth <= 800
              ? cfg.previewPanelWidth
              : state.previewPanelWidth,
          detailsColumnWidths:
            cfg.detailsColumnWidths &&
            typeof cfg.detailsColumnWidths === "object"
              ? {
                  name:
                    typeof (cfg.detailsColumnWidths as Record<string, unknown>).name === "number"
                      ? clampColumnWidth("name", (cfg.detailsColumnWidths as Record<string, number>).name)
                      : state.detailsColumnWidths.name,
                  size:
                    typeof (cfg.detailsColumnWidths as Record<string, unknown>).size === "number"
                      ? clampColumnWidth("size", (cfg.detailsColumnWidths as Record<string, number>).size)
                      : state.detailsColumnWidths.size,
                  extension:
                    typeof (cfg.detailsColumnWidths as Record<string, unknown>).extension === "number"
                      ? clampColumnWidth("extension", (cfg.detailsColumnWidths as Record<string, number>).extension)
                      : state.detailsColumnWidths.extension,
                  modifiedMs:
                    typeof (cfg.detailsColumnWidths as Record<string, unknown>).modifiedMs === "number"
                      ? clampColumnWidth("modifiedMs", (cfg.detailsColumnWidths as Record<string, number>).modifiedMs)
                      : state.detailsColumnWidths.modifiedMs,
                }
              : state.detailsColumnWidths,
          detailsColumnOrder: Array.isArray(cfg.detailsColumnOrder)
            ? sanitizeDetailsColumnOrder(cfg.detailsColumnOrder)
            : state.detailsColumnOrder,
          maxPreviewSizeBytes:
            typeof cfg.maxPreviewSizeBytes === "number" &&
            cfg.maxPreviewSizeBytes >= 1024
              ? cfg.maxPreviewSizeBytes
              : state.maxPreviewSizeBytes,
          pluginsConfig:
            cfg.pluginsConfig && typeof cfg.pluginsConfig === "object"
              ? { ...state.pluginsConfig, ...migratedPluginsConfig }
              : state.pluginsConfig,
          previewAllowedExtensions: Array.isArray(cfg.previewAllowedExtensions)
            ? normalizeExtensionList(cfg.previewAllowedExtensions)
            : state.previewAllowedExtensions,
          previewExcludedExtensions: Array.isArray(cfg.previewExcludedExtensions)
            ? normalizeExtensionList(cfg.previewExcludedExtensions)
            : state.previewExcludedExtensions,
          confirmDelete:
            typeof cfg.confirmDelete === "boolean"
              ? cfg.confirmDelete
              : state.confirmDelete,
          conflictStrategy:
            cfg.conflictStrategy === "ask" ||
            cfg.conflictStrategy === "overwrite" ||
            cfg.conflictStrategy === "skip" ||
            cfg.conflictStrategy === "rename"
              ? cfg.conflictStrategy
              : state.conflictStrategy,
          queueRetention:
            cfg.queueRetention && typeof cfg.queueRetention === "object"
              ? { ...state.queueRetention, ...cfg.queueRetention }
              : state.queueRetention,
          logFormat:
            cfg.logFormat === "json" || cfg.logFormat === "text"
              ? cfg.logFormat
              : state.logFormat,
          logLevel:
            cfg.logLevel === "debug" ||
            cfg.logLevel === "info" ||
            cfg.logLevel === "warn" ||
            cfg.logLevel === "error"
              ? cfg.logLevel
              : state.logLevel,
          bookmarks: importedBookmarks,
          bookmarkGroups: importedBookmarkGroups,
          fontSettings:
            cfg.fontSettings && typeof cfg.fontSettings === "object"
              ? { ...state.fontSettings, ...cfg.fontSettings }
              : state.fontSettings,
          keybindings: importedKeybindings,
          panes: resolvedPanes,
          refreshVersion: state.refreshVersion + 1,
        }));
      },
    })
);

// --- 自動儲存設定檔至磁碟 (Auto-save Settings to settings.json) ---
let isAutoSaveEnabled = false;
let lastSavedSettingsJson = "";
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

export function enableConfigAutoSave(): void {
  isAutoSaveEnabled = true;
  lastSavedSettingsJson = useAppStore.getState().exportConfigJson();
}

export function disableConfigAutoSave(): void {
  isAutoSaveEnabled = false;
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
}

export function isConfigAutoSaveEnabled(): boolean {
  return isAutoSaveEnabled;
}

export async function saveSettingsToFile(targetPath?: string): Promise<string> {
  const jsonStr = useAppStore.getState().exportConfigJson();
  const res = await apiSaveConfigFile(jsonStr, targetPath);
  lastSavedSettingsJson = jsonStr;
  return res;
}

export function scheduleAutoSave(delayMs = 600): void {
  if (!isAutoSaveEnabled) return;
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
  }
  autoSaveTimer = setTimeout(async () => {
    autoSaveTimer = null;
    try {
      await saveSettingsToFile();
    } catch (err) {
      console.error("Auto-saving settings failed:", err);
    }
  }, delayMs);
}

export async function flushAutoSave(): Promise<string | void> {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (!isAutoSaveEnabled) return;
  return saveSettingsToFile().catch((err) => {
    console.error("Flush auto-saving settings failed:", err);
  });
}

// 訂閱 Store 狀態變更：只要可持久化的設定 slice 產生變更，自動排程防抖儲存至磁碟
useAppStore.subscribe((state) => {
  if (!isAutoSaveEnabled) return;
  const currentJson = state.exportConfigJson();
  if (currentJson !== lastSavedSettingsJson) {
    scheduleAutoSave();
  }
});
