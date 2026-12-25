export type EntryKind =
  | "directory"
  | "symlink"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "code"
  | "document"
  | "executable"
  | "file";

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  isHidden: boolean;
  isReadonly: boolean;
  size: number;
  modifiedMs: number;
  createdMs: number;
  extension: string;
  kind: EntryKind;
}

export interface DirectoryListing {
  path: string;
  parentPath: string | null;
  entries: FileEntry[];
  totalFiles: number;
  totalDirs: number;
  totalSize: number;
  fromCache: boolean;
  elapsedMs: number;
}

export interface VolumeInfo {
  name: string;
  mountPoint: string;
  fileSystem: string;
  totalSpace: number;
  availableSpace: number;
  isRemovable: boolean;
}

export interface SpecialLocation {
  id: string;
  label: string;
  path: string;
  icon: string;
}

export interface SystemLocations {
  osPlatform: string;
  homeDir: string;
  volumes: VolumeInfo[];
  specialLocations: SpecialLocation[];
}

export type TransferJobType = "copy" | "move" | "delete" | "trash";
export type ConflictStrategy = "ask" | "overwrite" | "skip" | "rename";

export interface PendingDeletePrompt {
  jobType: "trash" | "delete";
  items: FileEntry[];
}

export interface TransferConflictItem {
  sourcePath: string;
  targetPath: string;
  name: string;
  isDir: boolean;
  sourceSize: number;
  targetSize: number;
  sourceModifiedMs: number;
  targetModifiedMs: number;
}
export type JobStatus =
  | "queued"
  | "scanning"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export interface TransferSourceItem {
  path: string;
  name: string;
  isDir: boolean;
}

export interface TransferJobSnapshot {
  id: string;
  jobType: TransferJobType;
  sources: string[];
  sourceItems?: TransferSourceItem[];
  destination: string | null;
  conflictStrategy: ConflictStrategy;
  status: JobStatus;
  totalBytes: number;
  processedBytes: number;
  totalFiles: number;
  processedFiles: number;
  skippedFiles: number;
  overwrittenFiles: number;
  renamedFiles: number;
  currentFile: string;
  speedBytesPerSec: number;
  createdAtMs: number;
  completedAtMs?: number | null;
  errorMessage: string | null;
}

export interface QueueRetentionPolicy {
  keepHistory: boolean;
  retentionDays: number;
  maxEvents: number;
}

export interface BatchRenameRule {
  findText: string;
  replaceText: string;
  useRegex: boolean;
  caseSensitive: boolean;
  prefix: string;
  suffix: string;
  caseTransform: "none" | "lower" | "upper" | "title";
  sequenceEnabled: boolean;
  sequenceStart: number;
  sequenceStep: number;
  sequencePadding: number;
  sequencePosition: "prefix" | "suffix" | "replace_name";
  extensionOverride: string;
}

export interface BatchRenamePreviewItem {
  originalPath: string;
  originalName: string;
  newName: string;
  newPath: string;
  changed: boolean;
  hasConflict: boolean;
  error: string | null;
}

export interface BatchRenameExecutionResult {
  successCount: number;
  skippedCount: number;
  errors: string[];
  undoPairs: [string, string][];
}

export type ChecksumAlgorithm = "sha256" | "md5";

export interface FileChecksumResult {
  path: string;
  size: number;
  modifiedMs: number;
  algorithm: ChecksumAlgorithm;
  digest: string | null;
  cancelled: boolean;
  elapsedMs: number;
}

export interface ChecksumProgressEvent {
  taskId: string;
  path: string;
  algorithm: ChecksumAlgorithm;
  processedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface CachedAlgorithmDigest {
  digest: string;
  elapsedMs: number;
}

export interface CachedFileChecksum {
  path: string;
  size: number;
  modifiedMs: number;
  sha256?: CachedAlgorithmDigest;
  md5?: CachedAlgorithmDigest;
}

export interface ActiveChecksumTask {
  taskId: string;
  path: string;
  algorithm: ChecksumAlgorithm;
  processedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface FilePreviewData {
  path: string;
  name: string;
  kind: EntryKind;
  size: number;
  modifiedMs: number;
  isBinary: boolean;
  textPreview: string | null;
  totalLines: number | null;
  dirItemCount: number | null;
  hasMore?: boolean;
  loadedBytes?: number;
}

export interface FileChunkData {
  path: string;
  offset: number;
  bytesRead: number;
  totalSize: number;
  content: string;
  isBinary: boolean;
  hasMore: boolean;
}

export interface ItemDetailedInfo {
  name: string;
  path: string;
  parentPath: string;
  isDir: boolean;
  isSymlink: boolean;
  symlinkTarget: string | null;
  isHidden: boolean;
  isReadonly: boolean;
  size: number;
  modifiedMs: number;
  createdMs: number;
  accessedMs: number;
  extension: string;
  kind: EntryKind;
  typeDescription: string;
}

export interface DirStats {
  totalFiles: number;
  totalDirs: number;
  totalBytes: number;
}

export type SortField = "name" | "size" | "modifiedMs" | "extension";
export type SortDirection = "asc" | "desc";
export type ViewMode = "details" | "compact" | "tiles" | "grid" | "largeGrid";
export type ThemeMode = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";
export type ColorPresetId =
  | "slate"
  | "neutral"
  | "nord"
  | "tokyo-night"
  | "solarized"
  | "catppuccin"
  | "dracula"
  | "synthwave"
  | "everforest"
  | "gruvbox"
  | "rose-pine"
  | "high-contrast";
export type AccentPresetId =
  | "blue"
  | "indigo"
  | "violet"
  | "pink"
  | "rose"
  | "orange"
  | "amber"
  | "emerald"
  | "teal"
  | "cyan";
export type AccentColor = AccentPresetId | string;

export interface ExternalPluginThemeTokens {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
}

export interface TabItem {
  id: string;
  title: string;
  path: string;
  history: string[];
  historyIndex: number;
  color: string; // e.g. "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#a855f7", "none"
  locked: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
  viewMode: ViewMode;
  filterQuery: string;
  selectedPaths: string[];
  lastSelectedPath: string | null;
  pendingFocusPath?: string | null;
}

export type PaneId = "left" | "right";

export interface ArchiveInspectorState {
  archivePath: string;
  currentPath: string;
  selectedEntryPath: string | null;
}

export interface PreparedArchivePreview {
  token: string;
  url: string;
  mimeType: string;
  size: number;
}

export interface NativeContextMenuResult {
  invoked: boolean;
}

export type ShortcutActionId =
  | "rename_selected"
  | "batch_rename"
  | "copy_selected"
  | "cut_selected"
  | "paste_items"
  | "trash_selected"
  | "delete_permanent"
  | "new_tab"
  | "close_tab"
  | "lock_tab"
  | "refresh"
  | "new_folder"
  | "select_all"
  | "focus_search"
  | "go_up"
  | "toggle_queue"
  | "toggle_sidebar"
  | "toggle_hidden"
  | "open_terminal"
  | "open_details";

export interface KeybindingItem {
  id: ShortcutActionId;
  label: string;
  description: string;
  keyCombo: string; // e.g. "F2", "Ctrl+Shift+R", "Ctrl+C", "Shift+Delete"
  defaultCombo: string;
}

export interface FontSettings {
  fontFamily: string;
  fontSizePx: number;
  rowHeightPx: number;
  uiFontSizePx: number;
}

export interface DetailsColumnWidths {
  name: number;
  size: number;
  extension: number;
  modifiedMs: number;
}

export type DetailsColumnId = keyof DetailsColumnWidths;

export type SidebarBlockId = "quickAccess" | "bookmarks" | "drives";

export interface SidebarBlockConfig {
  id: SidebarBlockId;
  visible: boolean;
  collapsed: boolean;
  heightPx: number | null;
}

export interface BookmarkGroup {
  id: string;
  name: string;
  collapsed: boolean;
}

export interface BookmarkItem {
  label: string;
  path: string;
  groupId?: string | null;
}

export interface DragPayload {
  sourcePane: PaneId;
  paths: string[];
}

export type LogFormat = "json" | "text";
export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogRecord {
  timestamp: string;
  level: string;
  target: string;
  event: string;
  message: string;
  context?: Record<string, unknown> | null;
  pid: number;
  os: string;
}

export interface ArchiveImageEntry {
  entryPath: string;
  name: string;
  size: number;
  extension: string;
  mimeType: string;
}

export interface ArchiveImageListResult {
  archivePath: string;
  format: string;
  totalEntries: number;
  images: ArchiveImageEntry[];
}

export interface ArchiveImageData {
  archivePath: string;
  entryPath: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
}

export interface ExternalPluginDescriptor {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  category: "viewer" | "tool";
  apiVersion: number;
  entry: string;
  entryUrl: string;
  extensions: string[];
  defaultEnabled: boolean;
  bypassSizeLimit: boolean;
  maxFileSizeBytes: number;
  rootDir: string;
}

export interface ExternalPluginLoadError {
  pluginDir: string;
  message: string;
}

export interface ExternalPluginScanResult {
  pluginsDir: string;
  plugins: ExternalPluginDescriptor[];
  errors: ExternalPluginLoadError[];
}

export interface ExternalPluginInstallResult {
  installed: ExternalPluginDescriptor;
  replaced: boolean;
  scan: ExternalPluginScanResult;
}


