> 🌐 **English** | [繁體中文](CHANGELOG.zh-TW.md)

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.23.0] - 2026-12-28

### Changed
- **Drive Bar Default New-Tab Opening with Tab Deduplication** (`src/components/DriveBar.tsx`, `src/i18n/`):
  - Clicking a drive in the top **Drive Bar** now opens that drive in a new tab by default (`addTab`), while strictly honoring tab path deduplication (automatically focusing the existing tab when that drive root is already open).

### Fixed
- **WebView2-Safe Tab Drag-and-Drop Reordering** (`src/components/TabBar.tsx`, `src/store/useAppStore.ts`, `src/components/TabBar.integration.test.tsx`):
  - Replaced HTML5 `draggable` tab reordering (which was intercepted by Tauri 2 WebView2's `dragDropEnabled: true` on Windows) with horizontal mouse-event drag-and-drop featuring live left/right drop indicators, accidental-click suppression, preserved file drop onto tabs, and immediate `settings.json` auto-save persistence in `reorderTabs`.

## [0.22.0] - 2026-12-25

### Changed
- **Top Drive Bar & Unified Bookmarks Sidebar** (`src/components/DriveBar.tsx`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/store/useAppStore.ts`, `src/i18n/`):
  - Moved **Drives & Devices** out of the left sidebar into a dedicated, compact **Top Drive Bar** directly above the tab strip, featuring drive pills with 2px usage indicators, free space, active-drive highlight, `Ctrl/Cmd+Click` & Middle-Click new-tab support, drag-and-drop file transfer onto drives, a quick refresh button, and a toolbar **Drives** show/hide toggle (`showDriveBar` persisted in `settings.json`).
  - Simplified the left **Sidebar** into a focused **Unified Bookmarks** panel by integrating OS **Quick Access** as a collapsible, hideable dynamic system group at the top of the bookmarks list (`showQuickAccess` and `quickAccessCollapsed` persisted in `settings.json` with backward compatibility for older configs).

## [0.21.0] - 2026-12-25

### Added
- **Bookmarks A–Z Sort & Drag-to-Reorder** (`src/utils/bookmarks.ts`, `src/store/useAppStore.ts`, `src/components/Sidebar.tsx`, `src/types.ts`, `src/i18n/`):
  - Added a one-click **Sort A–Z / Z–A** toggle (`ArrowDownAZ` / `ArrowUpZA`) button in the Sidebar **Bookmarks** header using consistent Latin-first natural collation (`en`, so ASCII/English labels precede CJK regardless of OS locale) with path tie-breaking; clicking toggles between A–Z and Z–A and is disabled when no section has ≥ 2 bookmarks.
  - Added WebView2-safe mouse-event vertical drag-and-drop reordering on bookmark rows with live top/bottom drop indicators and accidental-click suppression, preserving file drag-and-drop onto bookmarks and persisting exact custom order in `settings.json`.
- **Bookmark Groups, Context Menus, Inline Rename & New-Tab Navigation** (`src/components/BookmarkContextMenu.tsx`, `src/components/Sidebar.tsx`, `src/utils/bookmarks.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - Added 1-level collapsible **Bookmark Groups** rendered above ungrouped bookmarks (persisted backward-compatibly via `bookmarkGroups` and optional `bookmarks[].groupId` in `settings.json`; deleting a group safely ungroups its bookmarks with zero data loss).
  - Added right-click context menus for bookmarks (**Open**, **Open in New Tab**, **Rename**, **Move to Group / Ungrouped / New Group**, **Copy Path**, **Open Terminal Here**, **Reveal in File Explorer**, **Remove**) and group headers (**Rename**, **Sort Group A–Z**, **Expand/Collapse**, **Delete Group**).
  - Added inline renaming (`Enter`/blur commits, `Esc` cancels) for bookmarks and groups, cross-group mouse drag-and-drop (including dropping onto collapsed group headers and a drop-to-ungroup zone), vertical drag-reordering of groups, and `Ctrl/Cmd+Click` / Middle-Click on bookmarks to open in a new tab.

### Fixed
- **Duplicate Copy on External or Cross-Disk Drag-and-Drop** (`src/App.tsx`, `src/dragDropDeduplication.integration.test.tsx`):
  - Fixed an async `useEffect` listener leak in `getCurrentWebview().onDragDropEvent` (and Tauri `listen` hooks) where cleanup ran before the async registration resolved (e.g., when startup `settings.json` updated language or conflict strategy, or under `React.StrictMode`), leaving duplicate drop listeners active and enqueuing two identical copy jobs per drop.
  - Stored `handleExternalDroppedFiles` in a ref so `onDragDropEvent` registers once per mount with a `disposed` cancellation guard, plus a 500 ms identical-payload drop deduplication guard as defense-in-depth.

## [0.20.0] - 2026-12-23

### Added
- **Customizable & Resizable Sidebar (Level 1 Layout)** (`src/components/Sidebar.tsx`, `src/utils/sidebarLayout.ts`, `src/store/useAppStore.ts`, `src/App.tsx`, `src/i18n/`):
  - Added a toolbar Sidebar toggle and customizable `Ctrl+B` shortcut (`toggle_sidebar`) to show or hide the left navigation sidebar.
  - Added horizontal drag-resize on the right edge of the sidebar (`160–420px`, double-click to reset to `224px`).
  - Added per-block customization for **Quick Access**, **Bookmarks**, and **Drives & Devices**: drag-and-drop block headers directly to reorder, one-click Close (`×`) button on every block header (plus a close-sidebar button in the sidebar header), clickable section headers to collapse/expand, vertical drag-resize handles for per-block height (`72–600px`, double-click for auto height), a compact restore menu with hidden-block badge, and an empty-state restore action when all blocks are hidden.
  - Persisted `showSidebar`, `sidebarWidth`, and `sidebarBlocks` in `settings.json` with clamping, deduplication, backward compatibility for older configs, and factory-reset support.
- **Five File View Modes (Details, Compact List, Tiles, Medium Grid, Large Thumbnails)** (`src/components/FilePane.tsx`, `src/utils/viewModes.ts`, `src/utils/keyboardNavigation.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - Expanded per-tab `ViewMode` from 2 modes to 5 modes: **Details**, **Compact List** (high-density virtualized rows), **Tiles** (multi-column horizontal cards with icon, type, and size), **Medium Grid**, and **Large Thumbnails** (lazy-loaded image previews via `convertFileSrc` with icon fallback).
  - Replaced the binary view toggle with a compact 5-mode segmented switcher in the `FilePane` toolbar, with full 2D arrow-key navigation, marquee selection, and `settings.json` sanitization/persistence.
- **Drag-Reorderable Details View Columns** (`src/components/FilePane.tsx`, `src/utils/detailsColumns.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - Added horizontal mouse-event drag-and-drop reordering on Details column headers (`Name`, `Size`, `Type`, `Date Modified`) with live drop indicators, click-to-sort preservation, and `detailsColumnOrder` persistence in `settings.json`.

## [0.19.0] - 2026-12-21

### Added
- **On-Demand File Checksum Workflow (SHA-256 / MD5), Cross-Tab Cache, Progress & Target Verification** (`src-tauri/src/system_ops.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/models.rs`, `src/store/useAppStore.ts`, `src/components/ChecksumSection.tsx`, `src/components/PreviewPanel.tsx`, `src/components/DetailsModal.tsx`, `src/utils/checksumUtils.ts`):
  - Removed CRC32 and replaced all-at-once hashing with independent **SHA-256** and **MD5** buttons so only the selected algorithm is computed, cutting CPU overhead roughly in half when only one digest is needed.
  - Added streaming progress reporting (`checksum-progress` Tauri event) and instant cancellation (`cmd_cancel_checksum` backed by `ChecksumTaskRegistry` + `AtomicBool`) so large-file hashing shows live progress and can be aborted cleanly at any time.
  - Moved checksum results and active tasks into global in-memory store state (`useAppStore`) validated against `(size, modifiedMs)` so switching tabs or reopening the Details dialog preserves computed hashes and background progress without losing results.
  - Added one-click Copy buttons for every computed digest and an always-visible target hash comparison input that auto-detects 64-char SHA-256 / 32-char MD5 (case- and whitespace-insensitive) and offers one-click compute when the pasted algorithm has not yet been calculated.
- **Real-Time Directory Watcher Auto-Refresh & Post-Archive Highlighting** (`src-tauri/src/fs_ops.rs`, `src-tauri/src/lib.rs`, `src/App.tsx`, `src/components/FilePane.tsx`, `src/utils/dirWatchMatch.ts`):
  - Connected `FsCacheState`'s OS filesystem watcher (`notify`) to a debounced `fs://dir-changed` event emitter (250 ms trailing debounce, 1000 ms max wait, ignoring read-only `Access` events, deduplicated watched directories) so any mutation in an open directory — including asynchronous native shell actions (7-Zip, Windows "Compress to ZIP"), built-in ZIP compression/extraction, or external tools — automatically refreshes matching panes without manual F5.
  - Upgraded explicit `refreshVersion` reloads in `FilePane` to bypass the LRU cache (`force = true`), invalidated extracted output paths in `cmd_extract_archive`, and automatically highlighted newly created `.zip` archives or extracted folders after completion.
- **Detailed Transfer Queue Path & Action Logging** (`src-tauri/src/models.rs`, `src-tauri/src/queue.rs`, `src/components/QueueDrawer.tsx`, `src/types.ts`, `src/i18n/`):
  - Snapshotted per-source metadata (`TransferSourceItem`: normalized path, basename, and file/directory kind) at enqueue time alongside `completedAtMs` so deleted, trashed, or moved items remain traceable even after disappearing from disk.
  - Enhanced `QueueDrawer` cards to display explicit action badges (`Copy`, `Move`, `Move to Trash`, `Delete Permanently`), timestamps, file/folder icons and kind pills, selectable full `From` / `To` paths, and an expandable per-item path list for multi-item operations.

### Fixed
- **Skip WinGet Release PR Cleanly Until Package Is Published** (`.github/workflows/release.yml`):
  - Added a preflight check in `publish-winget` against `microsoft/winget-pkgs` (`manifests/t/twasa/RustFileManager`) so releases cleanly skip `winget-releaser` with a notice (zero errors) while the initial Microsoft WinGet submission is not yet approved, and automatically resume once published.
- **Windows Native Context Menu "Properties" Dialog Error** (`src-tauri/src/native_context_menu.rs`):
  - Replaced the per-invocation one-shot Win32 STA thread with a lazily initialized persistent Shell STA worker thread (`rfm-win-shell-sta`) running a continuous `GetMessageW` message pump. Keeping the COM STA apartment and helper window alive after `IContextMenu::InvokeCommand` returns prevents asynchronous Shell verbs such as **Properties** (`SHMultiFileProperties`) from failing with a "Desktop" error dialog ("The properties for this item are not available").
  - Added RAII `GWLP_USERDATA` restoration and Windows unit tests verifying persistent STA thread/HWND reuse and `"properties"` verb availability for both file items and directory backgrounds.

## [0.18.0] - 2026-12-21

### Added
- **OS Native Context Menu Integration** (`src-tauri/src/native_context_menu.rs`, `src-tauri/src/lib.rs`, `src/components/ContextMenu.tsx`, `src/App.tsx`, `src/api.ts`, `src/i18n/`):
  - Added a hybrid **System Context Menu...** entry inside RFM's custom context menu and direct **`Shift+Right-Click`** support on `FilePane` items (single/multi-select) and directory empty space, while hiding it in `ArchivePane` virtual entries and unsupported platforms.
  - Implemented full Win32 Shell `IContextMenu` / `IContextMenu2` / `IContextMenu3` on Windows (dedicated STA thread, hidden message window for owner-drawn submenus, `CMF_EXTENDEDVERBS`, `GetCursorPos` DPI-accurate positioning, RAII COM/HANDLE cleanup, and `AtomicBool` re-entrancy guard) to surface third-party shell extensions (7-Zip, TortoiseGit, VS Code, etc.).
  - Implemented native AppKit `NSMenu` on macOS (Open With via LaunchServices/`NSWorkspace`, Quick Look, Get Info, and Reveal in Finder) and gated off the entry cleanly on Linux.
  - Automatically invalidates directory cache and refreshes the active pane only when a native menu action is actually invoked.

## [0.17.0] - 2026-12-18

### Added
- **Universal In-Memory Archive Preview (`rfm-archive://`)** (`src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/lib.rs`, `src/components/PreviewPanel.tsx`, `plugins/`):
  - Generalized archive entry streaming via an in-memory `ArchivePreviewSessionStore` (SHA-256 cache key, 256 MiB / 32-entry LRU eviction, HTTP `200` / `206 Partial Content` / `416` / `HEAD` support) and `parse_virtual_archive_path` text/chunk reading so images, PDFs, audio/video with range seeking, Markdown, source code/text, and sandboxed external plugins (`rfm-plugin/v1`) all preview inside archives without full extraction.
  - Added unified `ArchivePasswordPrompt` unlock handling across all archive preview plugins and in-memory verified password reuse across sessions.
- **Archive Preview Settings Parity, Force Load & System Default Open** (`src-tauri/src/system_ops.rs`, `src/components/ArchivePane.tsx`, `src/components/PreviewPanel.tsx`):
  - Aligned archive entries with `maxPreviewSizeBytes` (up to 100 MiB default cap, up to 256 MiB on **Force Load Preview**) and extension allow/exclude policies.
  - Added streaming single-entry temp extraction (`extract_single_archive_entry_to_temp`, 1 GiB Zip Bomb ceiling, startup cleanup) for **Open with System Default**, `ArchivePane` double-click/`Enter`, virtual archive checksum calculation, and archive-anchored Terminal/Reveal actions.

### Changed
- **Unified Built-in Plugin IDs (`builtin.*`) & Settings Schema v2** (`plugins/*/index.ts`, `plugins/*/plugin.json`, `src/store/useAppStore.ts`, `src/components/SettingsModal.tsx`):
  - Standardized all six built-in preview plugins to `builtin.image`, `builtin.media`, `builtin.markdown`, `builtin.code`, `builtin.pdf`, and `builtin.archive` (removing the duplicate `VirtualArchiveImageViewer`).
  - Upgraded settings export to `schemaVersion: 2` and added one-time migration (`rfm.preview.pdf` -> `builtin.pdf`, `rfm.preview.archive-images` -> `builtin.archive`) when importing `schemaVersion < 2` configs.

## [0.16.1] - 2026-12-16

### Fixed
- **Archive Pane `PageUp` / `PageDown` Keyboard Navigation** (`src/components/ArchivePane.tsx`):
  - Unified Archive Pane cursor navigation on `computeKeyboardNavigation` so `PageUp` and `PageDown` jump by the visible viewport page size alongside `ArrowUp`, `ArrowDown`, `Home`, and `End`, and automatically scroll the selected entry into view.

## [0.16.0] - 2026-12-15

### Added
- **Customizable Color Styles, Accent Colors & System Theme** (`src/theme/`, `src/types.ts`, `src/store/useAppStore.ts`, `tailwind.config.js`, `src/index.css`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `src/plugins/ExternalPluginFrame.tsx`, `src/i18n/`):
  - Added `system` (Follow OS) theme mode with live `prefers-color-scheme` tracking alongside `dark` and `light` modes.
  - Added 12 built-in surface color presets (`Slate`, `Neutral`, `Nord`, `Tokyo Night`, `Solarized`, `Catppuccin`, `Dracula`, `Synthwave`, `Everforest`, `Gruvbox`, `Rosé Pine`, `High Contrast`) with paired dark/light palettes, automatic accent pairing on switch, and theme-aware scrollbar styling.
  - Extracted interactive UI highlight colors into semantic `accent-*` Tailwind CSS variables (`--rfm-accent-50..950`) with 10 accent presets (`Blue`, `Indigo`, `Violet`, `Pink`, `Rose`, `Orange`, `Amber`, `Emerald`, `Teal`, `Cyan`), a custom hex color picker, one-click reset, backward-compatible `settings.json` persistence, and optional `themeTokens` syncing to sandboxed external plugins.

## [0.15.1] - 2026-12-15

### Fixed
- **Password-Protected Archive Browsing, Image Preview & Extraction** (`src-tauri/Cargo.toml`, `src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/system_ops.rs`, `src-tauri/src/lib.rs`, `src/components/ArchivePasswordPrompt.tsx`, `src/components/ArchivePane.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`):
  - Enabled `zip` `aes-crypto` feature so password-protected `.zip` / `.cbz` archives (both ZipCrypto and WinZip AES-128/256) decrypt cleanly alongside password-protected `.7z` / `.cb7` and `.rar` / `.cbr` archives.
  - Added optional `password` support to virtual archive directory listing, image preview, and extraction commands with structured `ARCHIVE_PASSWORD_REQUIRED` / `ARCHIVE_INVALID_PASSWORD` error codes.
  - Added an inline **ArchivePasswordPrompt** unlock form in both **Archive Pane** and **Archive Image Preview**, keeping unlocked passwords strictly in-memory for the current session (never persisted to `settings.json`).

## [0.15.0] - 2026-12-14

### Added
- **One-Click External Plugin Installation from ZIP & Uninstall** (`src-tauri/src/external_plugins.rs`, `src-tauri/src/lib.rs`, `src/plugins/externalHost.ts`, `src/components/SettingsModal.tsx`, `src/i18n/`):
  - Added `cmd_install_external_plugin_with_dialog` and `cmd_uninstall_external_plugin` with Zip Slip validation, Zip Bomb / archive size limits (50 MiB compressed / 100 MiB extracted / 500 entries), staged manifest & entry verification before replacing live plugins, and built-in ID collision protection.
  - Added **Install from ZIP** button and per-plugin **Uninstall** action in **Settings → Plugins** (`en` and `zh-TW` localized), supporting both nested (`<plugin-id>/plugin.json`) and flat ZIP archives with automatic hot-reload.

## [0.14.0] - 2026-12-14

### Added
- **Sandboxed External Plugin Host (`rfm-plugin/v1`)** (`src-tauri/src/external_plugins.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src/plugins/ExternalPluginFrame.tsx`, `src/plugins/externalHost.ts`, `src/plugins/registry.ts`, `src/components/PreviewPanel.tsx`, `src/components/SettingsModal.tsx`):
  - Added Rust external plugin discovery (`<app_dir>/plugins/<dir>/plugin.json`, overrideable via `RFM_PLUGINS_DIR`) with manifest validation (`apiVersion: 1`, `builtin.*` ID protection, extension normalization, and canonical path-traversal guards) plus a dedicated `rfm-plugin` Tauri custom URI scheme protocol serving self-contained plugin assets with strict per-iframe CSP and zero external network/IPC access.
  - Added `cmd_list_external_plugins`, `cmd_reload_external_plugins`, and `cmd_open_plugins_dir` commands, allowing standalone preview plugins (such as a future Office/OpenOffice viewer) to be added or updated without rebuilding the host application.
  - Added `ExternalPluginFrame` (`<iframe sandbox="allow-scripts">`) implementing the `rfm-plugin/v1` `postMessage` contract (zero-copy `ArrayBuffer` transfer, `maxFileSizeBytes` guard, live theme/language sync, `notify`, and host-controlled `open-external`), reactive `pluginRegistry` subscriptions, and **Reload External** / **Plugins Folder** controls with load diagnostics in **Settings → Plugins**.

## [0.13.1] - 2026-12-14

### Fixed
- **Windows Mapped SMB/CIFS Drive UNC Path Resolution** (`src-tauri/src/models.rs`, `src-tauri/src/fs_ops.rs`):
  - Fixed `normalize_path_str` stripping only `\\?\` from Windows verbatim UNC paths (`\\?\UNC\server\share`), which produced invalid relative `UNC/...` paths and caused "Path does not exist: UNC/..." errors when opening mapped network drives.
  - Preserved mapped drive-letter paths (e.g., `Z:/...`) during directory reads when `canonicalize()` resolves a mapped network drive to `\\?\UNC\...`, keeping breadcrumbs and parent navigation anchored on the drive letter.

## [0.13.0] - 2026-12-13

### Added
- **Light & Dark Theme Switching** (`src/types.ts`, `src/store/useAppStore.ts`, `tailwind.config.js`, `src/index.css`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `src/components/ImageFullscreenModal.tsx`):
  - Added a Light (white background) theme alongside the default Dark theme using CSS variable-backed Tailwind neutral tokens (`html.light` / `html.dark`) with high-contrast text/accent adjustments and light scrollbars, while keeping the fullscreen image lightbox permanently dark (`data-rfm-always-dark="true"`).
  - Added a one-click Sun/Moon theme toggle button in the top toolbar (`data-testid="toolbar-theme-toggle"`) and a Color Theme selector in **Settings -> Appearance**, persisted automatically in `settings.json` with full export/import and factory reset support (`en` and `zh-TW` localized).

### Changed
- **High-Visibility File List Column Dividers & Resize Handles** (`src/components/FilePane.tsx`, `src/i18n/`):
  - Added always-visible vertical separator lines and wider `12px` drag hit targets on the Details view header columns (Name, Size, Type, Date Modified) with hover/drag blue guide highlights, `col-resize` cursor locking while dragging, localized drag/double-click reset tooltips, and aligned vertical column borders on file rows.

## [0.12.0] - 2026-12-12

### Changed
- **Single-Pane Main View & Dedicated Read-Only Archive Pane** (`src/components/ArchivePane.tsx`, `src/App.tsx`, `src/store/useAppStore.ts`, `src/components/ContextMenu.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`):
  - Removed general-purpose Dual-Pane mode (`F6`, toolbar toggle, right-click "Open in Other Pane") in favor of a focused single main pane with tabs, sidebar shortcuts, and a dedicated read-only **Archive Pane** between the main file list and Preview Panel.
  - Legacy `settings.json` files containing `dualPaneEnabled` or `panes.right` remain safely importable without errors.

### Fixed
- **Fullscreen Image Preview Backdrop & Key-Repeat Navigation Leak** (`src/components/ImageFullscreenModal.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`, `plugins/image/ImagePreviewComponent.tsx`):
  - Changed the fullscreen lightbox backdrop and top bar to 100% opaque solid colors (`bg-black` / `bg-slate-950`) so the underlying file manager UI no longer bleeds through.
  - Kept `ImageFullscreenModal` mounted while async archive images load (displaying an in-modal loading/error state) and stopped immediate propagation for navigation keys, preventing held `ArrowUp` / `ArrowDown` key repeats from leaking into the main file list and exiting fullscreen / closing the Archive Pane.
- **Sidebar Navigation Lockout After Closing Archive List** (`src/components/ArchivePane.tsx`, `src/store/useAppStore.ts`):
  - Fixed a focus bug where closing an archive pane via Parent Directory (`↑`) left focus stuck on a hidden right pane, causing Sidebar Quick Access, Bookmarks, and Drives clicks to navigate the hidden pane instead of the visible main pane.
  - Closing the Archive Pane via `×` or Parent Directory (`↑`) at archive root now remembers dismissal for the current selection so it never auto-reopens unexpectedly, and navigating the main pane automatically closes the Archive Pane.

## [0.11.0] - 2026-12-11

### Added
- **Archive Dual-Pane Browsing & Image Previewer (`rfm.preview.archive-images`)** (`plugins/archive-images/`, `src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src/utils/previewPolicy.ts`):
  - Selecting or opening `.zip`, `.cbz`, `.7z`, `.cb7`, `.rar`, `.cbr`, `.tar`, `.tar.gz`, and `.tgz` archives automatically opens their virtual file list (`<archive>::<inner_path>`) in the right sub-pane, while keeping the left main pane permanently as the regular file pane. Pressing Go Up (`↑` or `Backspace`) at an archive root automatically closes the archive tab/pane.
  - Added Rust virtual archive directory listing (`read_archive_directory` in `fs_ops.rs` + `archive_preview.rs`) and `cmd_list_archive_images` / `cmd_read_archive_image` (using `zip`, `tar`, `flate2`, `sevenz-rust2`, and `unrar`) with natural alphanumeric sorting, `__MACOSX`/`._*` filtering, Zip Slip validation, entry-count caps (10,000), and bounded per-image streaming (20 MiB default cap).
  - Selecting any image inside an archive pane renders a dedicated full-size image viewer (zoom/fit, resolution, LRU cache) in the Preview Panel, with `bypassSizeLimit` policy support for large archives.
- **Resizable Details Columns & Fullscreen Image Preview** (`src/components/FilePane.tsx`, `src/components/ImageFullscreenModal.tsx`, `src/store/useAppStore.ts`, `plugins/image/ImagePreviewComponent.tsx`):
  - Details view columns (Name, Size, Type, Date Modified) now support drag-resizing via column border handles (double-click divider to reset) with persisted widths in `settings.json`.
  - Added a fullscreen lightbox modal (button or double-click image; arrow keys + `Home`/`End` to jump between images while staying fullscreen, non-passive wheel/keyboard zoom without simultaneous scrolling, `Esc` to close) for both regular images and archive images.

### Changed
- **OS-Tagged Release Asset Filenames** (`.github/workflows/release.yml`, `scripts/generate-package-manifests.mjs`):
  - Standardized all GitHub Release artifact filenames to include explicit OS identifiers (`win`, `macos`, `linux`): `Rust.File.Manager_<ver>_win_x64.msi`, `Rust.File.Manager_<ver>_win_x64_portable.zip`, `Rust.File.Manager_<ver>_macos_aarch64.dmg`, `Rust.File.Manager_<ver>_macos_x64.dmg`, `Rust.File.Manager_<ver>_linux_amd64.AppImage`, and `Rust.File.Manager_<ver>_linux_amd64.deb`, with Scoop / Homebrew / WinGet manifest generators updated to match.

## [0.10.1] - 2026-12-09

### Security
- **Rust Dependency Security Update (`serde_json`)** (`src-tauri/Cargo.lock`):
  - Upgraded `serde_json` from `1.0.154` to `1.0.157` to resolve `RUSTSEC-2026-0649` (RawValue Map deserialization validation) and `RUSTSEC-2026-0650` (stack overflow when parsing untrusted JSON `Value`).

### Fixed
- **Context Menu Viewport Clamping** (`src/components/ContextMenu.tsx`):
  - The right-click menu now measures its real size and opens upward/leftward when the cursor is near the bottom/right edge, so items are no longer cut off and unclickable. Menus taller than the window scroll instead of overflowing.
- **CI RustSec Audit Check Permissions** (`.github/workflows/ci.yml`):
  - Added job-level `checks: write` (alongside `contents: read`) to `security-audit` so `rustsec/audit-check` can publish GitHub Check Runs on `push` to `main` without failing with `403 Resource not accessible by integration`, while keeping top-level workflow permissions least-privilege (`contents: read`).

## [0.10.0] - 2026-12-07

### Added
- **Preview Extension Gating (Allow & Exclude Lists) & On-Demand Plain-Text Preview** (`src/utils/previewPolicy.ts`, `src/components/PreviewPanel.tsx`, `src/components/SettingsModal.tsx`, `src/store/useAppStore.ts`, `src/i18n/`):
  - Auto-preview now triggers only for enabled built-in plugins and user-defined **Additional Allowed Extensions** (`previewAllowedExtensions`), while **Excluded Extensions** (`previewExcludedExtensions`) take highest priority and skip auto-reading completely.
  - Unlisted extensions (such as large `.efu` plain-text index files) and excluded extensions never read file bytes automatically; the preview panel renders metadata immediately with one-click actions to **Preview as Plain Text (first 64 KB)** (with binary null-byte detection), **Allow / Remove Exclusion**, or **Open with Default App**.
  - Added tag-chip editors for both extension lists in **Settings -> Plugins** with automatic normalization, mutual exclusion, and full `settings.json` persistence/export/import support (localized in `en` and `zh-TW`).
  - Added unit and React integration tests (`src/utils/previewPolicy.test.ts`, `src/components/PreviewPanel.integration.test.tsx`).

### Changed
- **Zero-Freeze Chunked Text Preview & Zero-Waste I/O Pipeline** (`src/components/PreviewPanel.tsx`, `src/plugins/builtin/CodePreviewPlugin.tsx`, `src-tauri/src/fs_ops.rs`):
  - Capped initial text preview reads to **64 KB** (`Load More +64 KB`) for both auto-preview and Force Load, eliminating multi-megabyte IPC transfers and WebView2 DOM freezes on large plain-text files (e.g., 11 MB `.efu`, `.log`, `.csv`).
  - Enforced `maxPreviewSizeBytes` gating **before** invoking `cmd_read_file_preview`, skipped `cmd_read_file_preview` entirely for Image/Audio/Video/PDF plugins, and added `100 ms` selection debouncing for rapid keyboard navigation.
  - Replaced `CodePreviewPlugin`'s broad `kind === "document"` fallback with an explicit text/code extension list plus well-known extensionless files (`Dockerfile`, `Makefile`, `LICENSE`, `README`, `.gitignore`, `.env`), preventing false matches on binary Office/PDF files (`.docx`, `.xlsx`, `.pptx`, `.pdf`), and skipped regex highlighting on plain-text/data formats, lines > 1,000 chars, or > 2,000 lines.
  - Added UTF-8 character-boundary tail trimming (`trim_incomplete_utf8_tail`) to Rust `read_file_preview` and `read_file_chunk` so chunked multi-byte CJK/emoji text concatenates without `U+FFFD` corruption.

## [0.9.0] - 2026-12-04

### Security
- **Removed Runtime Dynamic JS Plugins & Hardened WebView CSP** (`src-tauri/tauri.conf.json`, `plugins/pdf/PdfPreviewComponent.tsx`, `src/plugins/`):
  - Removed runtime execution of untrusted external `.rfmp`/`.zip` JavaScript plugins (`new Function`, `window.RFM.TauriCore`, `plugins_ops.rs`) while keeping all 5 statically compiled built-in previewers (PDF, Image/SVG, Audio/Video, Markdown, Code) intact and toggleable in Settings.
  - Tightened Tauri CSP to `script-src 'self'` (removed `'unsafe-eval'`, `asset:`, `blob:`), `object-src 'none'`, and `frame-src 'self' blob:`; removed SMB/UNC wildcards (`\\*`, `\\?\UNC\**`) from `assetProtocol.scope`.
  - Added strict `%PDF-` magic-header validation in `PdfPreviewComponent` and removed unsafe fallback to raw `assetUrl` inside `<iframe>`.
- **Pure-Rust Safe Archive Engine** (`src-tauri/src/system_ops.rs`, `src-tauri/Cargo.toml`):
  - Replaced external `tar` CLI invocations with pure-Rust `zip` (v9), `tar`, and `flate2` crates supporting `.zip`, `.tar`, `.tar.gz`, and `.tgz`.
  - Eliminated CLI argument injection on `-`-prefixed filenames, TOCTOU races, Symlink/Hardlink Slip, and Zip Bombs (enforcing 50,000-entry and 4 GiB uncompressed ceilings via bounded streaming reads).
- **Explicit Portable Mode & OS/IPC Boundary Hardening** (`src-tauri/src/logger.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/clipboard_ops.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/queue.rs`):
  - Portable storage beside the executable now requires an explicit `portable.flag` file (bundled automatically in Portable ZIP and Scoop installs) or `RFM_PORTABLE=1`, preventing `Downloads/` hijacking.
  - Fixed macOS AppleScript command injection in clipboard copy (`osascript ... -- <argv>`), switched Linux clipboard copy to `stdin` piping (`wl-copy`/`xclip`), added Windows FFI `GlobalFree`/`GlobalSize` guards, and replaced hand-written Win32 `extern "system"` declarations with `windows-sys`.
  - Clamped `read_file_preview` `max_bytes` to `[1 KiB, 100 MiB]`, restricted direct `cmd_save_config_file`/`cmd_load_config_file` IPC to the default settings file (custom export/import paths continue through native `rfd::FileDialog`), and made deletion/transfer check `symlink_metadata` first so symlinks are never followed.
- **CI/CD & Supply-Chain Security** (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `src-tauri/Cargo.lock`):
  - Added CI `security-audit` job (`npm audit --omit=dev --audit-level=high` + SHA-pinned `rustsec/audit-check`) and upgraded `zip`, `lru`, `cookie`, `url`, and `pin-project-lite` to resolve all RustSec advisories.
  - Pinned third-party `vedantmgoyal9/winget-releaser` to a full commit SHA and switched Scoop/Homebrew tap git push authentication in `release.yml` from inline URL credentials to `http.extraHeader`.

## [0.8.1] - 2026-12-04

### Added
- **React UI Component Integration Tests** (`src/components/FilePane.integration.test.tsx`, `src/components/Sidebar.integration.test.tsx`, `src/components/ContextMenu.integration.test.tsx`):
  - Added `happy-dom` + `@testing-library/react` component integration tests covering real DOM lifecycle regressions: async parent cursor restoration race, out-of-order directory request cancellation, locked tab double-click navigation, live sidebar drive & free-space refresh, real-time `en` ↔ `zh-TW` language switching, and strongly-typed `ContextMenuActionId` dispatch.
- **Windows Portable ZIP Release Artifact & Package Manager Automation** (`scripts/generate-package-manifests.mjs`, `scripts/generate-package-manifests.test.mjs`, `.github/workflows/release.yml`, `README.md`, `README.zh-TW.md`):
  - Automatically packages and uploads `Rust.File.Manager_<version>_x64_portable.zip` (with `rust-file-manager.exe` and `LICENSE`) alongside native installers and includes it in `SHA256SUMS.txt`.
  - Added cross-platform manifest generator and downstream release jobs for **Scoop** (`twasa/scoop-bucket`), **Homebrew Cask** (`twasa/homebrew-tap`), and **WinGet** (`twasa.RustFileManager`), with least-privilege token separation and safe auto-skip when secrets are unset.
- **Pre-Publish Windows MSI & Portable Smoke Tests** (`.github/workflows/release.yml`):
  - Verifies Portable ZIP integrity (PE MZ header & size) and executes live `msiexec /i ... /qn` silent install, installed binary check, and `msiexec /x ... /qn` silent uninstall before publishing each Windows release.

### Changed
- **Parallel CI Workflow & Clippy Gate** (`.github/workflows/ci.yml`, `src-tauri/src/`):
  - Split CI into 3 parallel jobs (`frontend` on `ubuntu-latest`, `rust-windows` on `windows-latest`, `rust-linux` on `ubuntu-22.04`) with branch `concurrency` cancellation, explicit `timeout-minutes`, `cargo clippy --all-targets -- -D warnings`, and Node 24-ready `actions/checkout@v7` / `actions/setup-node@v7`.
  - Resolved all pre-existing Clippy warnings across `logger.rs`, `plugins_ops.rs`, `queue.rs`, `system_ops.rs`, and `fs_ops.rs`.
- **Atomic Draft-First Release Pipeline** (`.github/workflows/release.yml`):
  - Replaced racing per-platform release creation with `prepare-release` (version parity validation + single Draft Release) ➔ 4-platform parallel builds (local filename normalization, zero redundant download/re-upload) ➔ `finalize-release` (completeness assertion across all 6 artifacts + `SHA256SUMS.txt` + atomic publish).

## [0.8.0] - 2026-12-03

### Added
- **Full-Stack Internationalization (`en` & `zh-TW`)** (`src/i18n/`, `src/components/`, `src/App.tsx`, `plugins/`, `src/plugins/`):
  - Completed bilingual localization across all core UI screens, dialogs, menus, toolbars, toast notifications, and built-in preview plugins (Image, Media, Markdown, Code, PDF) with real-time language switching (no restart required).
  - Normalized backend-provided structured fields (Quick Access locations by `id`, `(Local Disk)` drive labels, `EntryKind` descriptions, and completed transfer job summaries) dynamically on the frontend.
- **Host SDK v1.1.0 i18n Exposure** (`src/plugins/hostSdk.ts`):
  - Exposed `useTranslation`, `getEffectiveLanguage`, and `formatI18n` on `window.RFM` so both built-in and external `.rfmp` preview plugins can localize dynamically.
- **Automated i18n CI Guardrail Test** (`src/i18n/noHardcodedCjk.test.ts`):
  - Added a Vitest static guardrail that scans `src/`, `plugins/`, and non-test Rust backend code in `src-tauri/src/` to prevent new hardcoded CJK strings from slipping outside `src/i18n/locales/zh-TW.ts`.

### Changed
- **Strongly-Typed Context Menu Dispatch** (`src/components/ContextMenu.tsx`, `src/App.tsx`):
  - Refactored context menu action routing from hardcoded display labels to a strongly-typed `ContextMenuActionId` union so menu actions work identically in every language.
- **English Standardization of Rust Backend Errors & Logs** (`src-tauri/src/`):
  - Standardized low-level backend error messages, file dialog titles, and structured diagnostic logs (`logs/rfm.jsonl`) in pure English for consistent debugging and international issue reports.
- **Language-Independent Playwright Demo Selectors** (`scripts/record-demo.mjs`, `src/components/`, `src/App.tsx`):
  - Replaced text/title-based selectors in `scripts/record-demo.mjs` with stable `data-testid` and `data-context-action` attributes so automated demo recording works identically in English and Traditional Chinese.

## [0.7.2] - 2026-12-02

### Added
- **Real-Time Drives & Free Space Refresh** (`src/utils/systemLocations.ts`, `src/utils/systemLocations.test.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/i18n/`):
  - Automatically refreshes sidebar drives, removable media / RAM disks, and available disk space on `F5` refresh, completed background transfer/delete jobs, window `focus` / `visibilitychange`, and lightweight 5-second background polling while visible (with structural equality guards to avoid redundant re-renders).
  - Added a manual refresh button next to the Sidebar `Drives & Devices` header.
- **Automated Playwright + WebView2 CDP Demo Recorder** (`scripts/record-demo.mjs`, `scripts/demo-fixture.mjs`, `scripts/demo-fixture.test.mjs`, `package.json`, `README.md`, `README.zh-TW.md`):
  - Added `npm run demo:record` to spin up an isolated portable sandbox with a clean, privacy-free `DemoWorkspace` fixture (Markdown, Rust source, SVG graphics, and 4 MB binary payload) without modifying user `settings.json`.
  - Automatically drives and records all 10 core feature scenes (Markdown/SVG/Code previews, type-to-select, parent cursor restoration, locked tabs, grid view, batch rename, batch bookmarking, cryptographic checksums, dual-pane chunked transfer queue, and plugin settings) via WebView2 CDP + `ffmpeg` into MP4, GIF, and 10 PNG screenshots.

### Changed
- **Automated GitHub Release Notes from CHANGELOG** (`.github/workflows/release.yml`, `scripts/extract-changelog.mjs`):
  - Added cross-platform Node.js extractor `scripts/extract-changelog.mjs` with Vitest unit tests (`scripts/extract-changelog.test.mjs`) to automatically extract the matching `## [X.Y.Z]` section from `CHANGELOG.md` into the GitHub Release body instead of using a static one-liner.
- **English-Default Changelog & Bilingual Switcher** (`CHANGELOG.md`, `CHANGELOG.zh-TW.md`):
  - Standardized `CHANGELOG.md` in English for GitHub Releases and international contributors, while preserving the full Traditional Chinese changelog in `CHANGELOG.zh-TW.md` with a top language switcher banner.
- **Automated Release Checksums (`SHA256SUMS.txt`) & Code Signing Policy Update** (`.github/workflows/release.yml`, `README.md`, `README.zh-TW.md`, `CODE_SIGNING.md`):
  - Added a post-build `publish-checksums` job to `.github/workflows/release.yml` that computes and uploads `SHA256SUMS.txt` covering all cross-platform release artifacts after all matrix builds finish.
  - Removed premature SignPath Foundation attribution from `README.md`, `README.zh-TW.md`, and `CODE_SIGNING.md` and clarified current checksum verification and signing status.

## [0.7.1] - 2026-12-01

### Fixed
- **Parent Cursor Restoration Race Condition** (`src/utils/focusRestoration.ts`, `src/components/FilePane.tsx`, `src/store/useAppStore.ts`, `src/App.tsx`):
  - Fixed a React lifecycle race condition where returning from a non-empty child directory caused `FilePane` to search the stale child directory listing before `loadDirectory` ran and prematurely clear `pendingFocusPath`.
  - Added `loadedPath` tracking, request sequencing (`loadRequestIdRef`), and `resolvePendingFocus` guards so cursor restoration waits until the parent directory actually finishes loading, then selects and centers (`align: "center"`) the exited subfolder (including basename fallback for canonicalized symlink/junction paths).
  - Wired `Alt+Left` / `Alt+Right` keyboard history navigation shortcuts, fixed POSIX root `/` go-up navigation, and cleared `filterQuery` on `goBack` / `goForward` so active filters cannot hide the restored item.

## [0.7.0] - 2026-12-01

### Added
- **Parent Navigation Cursor Memory** (`src/types.ts`, `src/store/useAppStore.ts`, `src/components/FilePane.tsx`, `README.md`):
  - Automatically focuses and selects the exited child folder when navigating back to a parent directory via Backspace, the toolbar Up button, breadcrumbs, or Back (`Alt+Left`).
  - Automatically scrolls the virtualized list (`rowVirtualizer.scrollToIndex`) or grid view (`scrollIntoView`) to bring the restored folder into view.
- **Batch Bookmarking from Multi-Selection** (`src/components/ContextMenu.tsx`, `src/store/useAppStore.ts`, `src/App.tsx`, `src/i18n/`, `README.md`):
  - Dynamically shows "Add N Selected Folders to Bookmarks" in the context menu when multiple items containing directories are selected.
  - Supports case-insensitive path deduplication and automatic persistence to `settings.json`.
- **Unit Tests & i18n Alignment** (`src/store/useAppStore.test.ts`, `src/i18n/`):
  - Added unit tests covering `findDirectChildPath`, `pendingFocusPath`, and `addBookmarks` deduplication.
  - Updated English (`en`) and Traditional Chinese (`zh-TW`) localization dictionaries and types.

## [0.6.0] - 2026-11-30

### Added
- **Locked Tab Fixed Path, Auto-New Tab & Path Deduplication** (`src/store/useAppStore.ts`, `src/components/FilePane.tsx`, `src/components/TabBar.tsx`, `src/App.tsx`, `README.md`):
  - Locked tabs strictly freeze their current directory path and disable in-place Back/Forward history navigation.
  - Navigating to another folder from a locked tab automatically opens a new tab directly after the locked tab while inheriting its tab color.
  - Built-in path deduplication switches smoothly to an existing tab in the same pane when navigating to an already-open path.
  - Added 7 unit tests in `useAppStore.test.ts` covering locked navigation, history guards, and normalized path deduplication.

### Fixed
- **Release Workflow Windows MSI Filename Normalization** (`.github/workflows/release.yml`, `src-tauri/tauri.conf.json`):
  - Normalized WiX `language` configuration and added post-build release asset renaming so GitHub Release artifacts consistently publish clean `Rust.File.Manager_<version>_<arch>.msi` filenames without locale suffixes.
  - Configured `releaseDraft: false` so completed release workflows publish immediately.

## [0.5.0] - 2026-11-30

### Added
- **Internationalization (i18n) Support (`en` & `zh-TW`)** (`src/i18n/`, `src/store/useAppStore.ts`, `src/components/SettingsModal.tsx`, `src/components/Sidebar.tsx`, `src/components/TabBar.tsx`):
  - Added a lightweight, type-safe i18n module supporting English (`en`) and Traditional Chinese (`zh-TW`) with automatic OS/browser locale detection.
  - Added a live UI language switcher in Settings -> Appearance with persistent storage.
  - Added `src/i18n/i18n.test.ts` verifying translation key parity, interpolation, and fallbacks.
- **Unified Packaging & CI/CD via `rust-common` Submodule** (`common/`, `scripts/build-release.ps1`, `scripts/build-local.ps1`, `scripts/manage-code-signing.ps1`, `.github/workflows/`):
  - Integrated `twasa/rust-common` as a Git submodule (`common/`) and adopted shared `BuildCore.psm1` and composite GitHub Actions (`setup-rust`, `code-sign`).

### Fixed
- **Windows Authenticode Code Signing & TrustedPublisher Support** (`common/`):
  - Updated `rust-common` submodule to fix `Invoke-BinarySigning` parameter alignment and support `TrustedPublisher` / `LocalMachine` certificate trust provisioning.

## [0.4.2] - 2026-11-29

### Added
- **Custom Multi-Platform Application Icons** (`src-tauri/icons/*`, `src-tauri/tauri.conf.json`):
  - Added full high-resolution icon sets (Windows `.ico`, macOS `.icns`, Linux multi-size `.png`, and store assets) for desktop shortcuts, taskbar, Start menu, and app launchers.

### Changed
- **Normalized Local Windows MSI Artifact Filenames** (`scripts/build-release.ps1`, `scripts/build-release.sh`):
  - Automatically strips Tauri WiX locale suffixes (`_zh-TW` / `_en-US`) when exporting MSI packages to `release-artifacts/` so local release bundles consistently output `Rust File Manager_<version>_<arch>.msi`.

## [0.4.1] - 2026-11-28

### Fixed
- **Media Preview Controls Hygiene** (`plugins/media/MediaPreviewComponent.tsx`, `src/previewControlsClean.test.ts`):
  - Added `controlsList="nodownload"` and context-menu suppression on `<video>` and `<audio>` elements to remove redundant browser download actions.
- **Password-Protected PDF Preview Restore** (`src-tauri/src/lib.rs`, `plugins/pdf/PdfPreviewComponent.tsx`):
  - Removed the experimental `--enable-features=msPdfEnableAsPreview` flag to restore native Edge WebView2 PDF password unlock prompts, while keeping toolbar suppression parameters intact.
- **Dual-Mode Portable & Installed Config Persistence** (`src-tauri/src/logger.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/plugins_ops.rs`):
  - Added `is_directory_writable` detection to automatically store `settings.json`, logs, and plugins alongside the binary in portable mode or in standard OS user data directories (`%LOCALAPPDATA%\rust-file-manager`) when installed in read-only locations like `Program Files`.
- **Bookmark Persistence & Whitelist Purge Fix** (`src/store/useAppStore.ts`, `src/store/useAppStore.test.ts`):
  - Removed legacy hardcoded workspace path filters from `importConfigJson`, replaced with structural validation and Windows backslash normalization in `removeBookmark`, plus 5 bookmark persistence unit tests.

### Changed
- **Pure Windows MSI Installer & Custom Install Directory** (`src-tauri/tauri.conf.json`, `README.md`, `.github/workflows/release.yml`):
  - Switched Windows installer output to pure WiX `.msi` with `WixUI_InstallDir` allowing users to pick a custom installation folder.
- **Streamlined Release Packaging Scripts** (`scripts/build-release.ps1`, `scripts/build-release.sh`, `package.json`):
  - Focused default release builds on native OS installers (`.msi`, `.deb`/`.rpm`/`.AppImage`, `.dmg`) with opt-in `-PortableOnly` / `-IncludePortable` flags.

## [0.4.0] - 2026-11-27

### Added
- **WebView2 User Data Directory Isolation** (`src-tauri/src/lib.rs`):
  - Automatically configures `WEBVIEW2_USER_DATA_FOLDER` before startup (`data/webview` alongside the executable in portable mode, or per-install hashed folders in AppData for read-only installs).
- **Pure Factory Defaults & `settings.json` Single Source of Truth** (`src/store/useAppStore.ts`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `src-tauri/src/lib.rs`):
  - Removed implicit `localStorage` persistence so `settings.json` is the sole source of truth, added one-click factory reset (`resetToFactoryDefaults`), and hardened startup config initialization.
- **Tab Navigation History Capping & Purge** (`src/store/useAppStore.ts`, `src/components/SettingsModal.tsx`, `src/components/TabBar.tsx`):
  - Added `MAX_TAB_HISTORY = 50` trimming during navigation and config import, plus UI actions to clear a single tab's history or all tab history.
- **Local One-Click Build & Deploy Scripts** (`scripts/build-local.ps1`, `scripts/build-local.sh`, `npm run build:local`):
  - Compiles standalone `rfm` / `rfm.exe` and plugin bundles and deploys them directly to `$RFM_HOME` (default `~/RFM`).

### Fixed
- **PDF Preview Blocked by Missing CSP `frame-src`** (`src-tauri/tauri.conf.json`, `plugins/pdf/PdfPreviewComponent.tsx`):
  - Added `frame-src` and `object-src` rules (`asset:`, `http://asset.localhost`, `blob:`, `data:`), expanded `assetProtocol.scope` for Windows drives, and upgraded `PdfPreviewComponent` to render via `blob:` URLs.

## [0.3.0] - 2026-11-27

### Added
- **Standalone PDF Preview Plugin (`rfm.preview.pdf`)** (`plugins/pdf/`, `src/plugins/builtin/index.ts`):
  - Vector PDF rendering with fit-to-view, zoom controls, 90° rotation, copy full path, and open-in-default-viewer actions.
- **Micro-Kernel Plugin Host & Dynamic Loader** (`src-tauri/src/plugins_ops.rs`, `src/plugins/loader.ts`, `src/plugins/hostSdk.ts`):
  - Added `plugin.json` manifest spec, shared host SDK (`window.RFM`), in-app `.rfmp` plugin install/uninstall UI, and backend Zip Slip validation.
- **Plugin Packaging Scripts** (`scripts/build-plugins.ps1`, `scripts/build-plugins.sh`, `npm run package:plugins`).

### Changed
- **Modularized Built-in Preview Plugins** (`plugins/image/`, `plugins/media/`, `plugins/markdown/`):
  - Split image, media, and Markdown previewers into standalone plugin packages with individual `plugin.json` manifests.

## [0.2.1] - 2026-11-26

### Added
- **System Native Bidirectional Clipboard Integration** (`src-tauri/src/clipboard_ops.rs`, `src/api.ts`, `src/App.tsx`):
  - Copy/cut files between OS file managers (Windows Explorer, macOS Finder, Linux Nautilus) and Rust File Manager via native OS clipboard (`CF_HDROP` / `Preferred DropEffect` / `DROPFILES`) with live focus sync.
- **System Native Bidirectional Drag & Drop** (`tauri-plugin-drag`, `src/components/FilePane.tsx`, `src/App.tsx`):
  - Drag files out to external apps (media players, browsers, editors) and drag external files into panes, subfolders, tabs, or bookmarks.

### Fixed
- **Windows Explorer Drag-Out Copy Failure** (`src/components/FilePane.tsx`, `src/api.ts`, `src/App.tsx`):
  - Prevented HTML5 text drag interception via `e.preventDefault()` in `onDragStart`, normalized Windows backslashes for native OLE drag, and guarded against accidental same-directory drops.
- **Release Script Pre-Flight Checks** (`scripts/build-release.ps1`):
  - Added dependency verification and disk-space diagnostics before packaging.

## [0.2.0] - 2026-11-25

### Added
- **Micro-Kernel Preview Plugin Architecture** (`src/plugins/`):
  - Extensible `PluginRegistry` with settings toggles to enable/disable preview plugins dynamically.
- **Built-in Rich Preview Plugins**:
  - Image/SVG zoom viewer (`ImagePreviewPlugin`), native audio/video player (`MediaPreviewPlugin`), Markdown renderer (`MarkdownPreviewPlugin`), and syntax-highlighted code viewer (`CodePreviewPlugin`).
- **Chunked Streaming Preview for Large Files**:
  - Added `cmd_read_file_chunk` backend command and configurable preview size limit (default 5 MB) with on-demand chunk loading.

### Fixed
- **Tauri 2.x Asset Protocol 403 Forbidden for Media Previews** (`src-tauri/tauri.conf.json`):
  - Enabled `app.security.assetProtocol` with broad scope, updated CSP for `asset:` sources, and added fallback cards on playback errors.

## [0.1.4] - 2026-11-24

### Added
- **macOS Gatekeeper Post-Install Helper** (`scripts/macos-postinstall.sh`):
  - Convenience script to clear quarantine attributes (`xattr -cr`) on unsigned macOS builds.
- **Keyboard Cursor Navigation & Range Selection** (`src/utils/keyboardNavigation.ts`, `src/components/FilePane.tsx`):
  - Full `ArrowUp`/`ArrowDown`, `Shift` range selection, grid-mode arrow traversal, and `Home`/`End`/`PageUp`/`PageDown` navigation with input-field isolation.
- **Properties / Details Dialog (`Alt+Enter`)** (`src/components/DetailsModal.tsx`):
  - Detailed metadata, symlink targets, recursive directory/multi-item size calculation, timestamps, file attribute badges, and one-click MD5 / SHA-256 / CRC32 checksum verification.

### Fixed
- **Arrow Key Scrolling Without Moving Selection** (`src/components/FilePane.tsx`):
  - Intercepted default scroll container behavior so arrow keys move the file cursor and follow selection cleanly.
- **Context Menu Details Action Dispatch** (`src/App.tsx`, `src-tauri/src/fs_ops.rs`):
  - Fixed label matching for Properties actions and hardened root (`/`, `C:/`) and home (`~`) path inspection.

## [0.1.3] - 2026-11-22

### Added
- **Type-to-Select Quick Jump**: Prefix typing jump with single-letter cycling, floating status badge, and auto-clear on timeout or `Escape`.
- **Marquee / Rubber-Band Selection**: O(1) virtualized geometry intersection with standard Replace, `Ctrl`/`Cmd` Toggle, and `Shift` Union modifiers plus edge auto-scrolling.
- **Changelog Maintenance**: Introduced Keep-a-Changelog tracking in `CHANGELOG.md`.

### Fixed
- **Global Browser Context Menu & Hotkey Suppression**: Disabled default WebView context menus and browser shortcuts (`Ctrl+P`, `Ctrl+S`, `Ctrl+R`).
- **Type-Ahead Buffer Cleanup**: Moved buffer state to `useRef` to prevent premature timer resets across re-renders.

## [0.1.2] - 2026-11-19

### Changed
- **Native OS Dialogs for Settings Export/Import**: Replaced fixed export paths with native Save/Open file dialogs and added full path confirmation toasts.

## [0.1.1] - 2026-11-19

### Changed
- **UI Copy & Queue Drawer Auto-Hide**: Simplified toolbar Settings label and auto-collapsed the floating transfer queue 3 seconds after all jobs finish.

## [0.1.0] - 2026-11-18

### Added
- **High-Performance File Listing**: Rust + Tauri 2.x desktop architecture with `@tanstack/react-virtual`, `rayon` parallel directory scanning, and `lru` + `notify` caching.
- **Asynchronous Background Transfer Queue**: 2 MB chunked streaming copy/move, throughput reporting, conflict resolution strategies, and delete confirmation dialogs.
- **Color-Coded Lockable Tabs & Dual-Pane Mode**: Tab colors, tab locking (`Ctrl+L`), dual-pane commander layout (`F6`), and cross-pane drag-and-drop.
- **Customizable Fonts & Global UI Zoom**: Real-time font/size customization persisted to `settings.json`.
- **Advanced Batch Rename Tool**: Regex search/replace, zero-padded sequences, dynamic variables, live conflict preview, and one-click Undo.
- **Security Hardening & Structured Logging**: Zip Slip protection, Windows reserved filename guards, and rotating JSONL logs (`logs/rfm.jsonl`).
