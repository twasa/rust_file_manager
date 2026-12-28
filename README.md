> 🌐 **English** | [繁體中文](README.zh-TW.md)

# Rust File Manager

A cross-platform, high-performance desktop file manager built with **Rust**, **Tauri 2.x**, **React 18**, **TypeScript**, and **Tailwind CSS** for Windows, Linux, and macOS.

Designed for fast navigation of massive directories, Rust File Manager combines parallel Rust filesystem scanning, virtualized rendering, LRU directory caching with live filesystem watchers, background chunked transfer queues, customizable lockable tabs, a dedicated read-only archive inspector pane, batch renaming, and a modular preview plugin system — running **100% locally with zero telemetry**.

---

## Installation

### Windows

```powershell
# WinGet (system installer, x64 MSI)
winget install twasa.RustFileManager

# Scoop (portable install with persistent settings, Start Menu shortcut & `rfm` CLI shim)
scoop bucket add twasa https://github.com/twasa/scoop-bucket
scoop install twasa/rust-file-manager
```

You can also download the standalone `.msi` installer (`Rust.File.Manager_<version>_win_x64.msi`) or portable `.zip` (`Rust.File.Manager_<version>_win_x64_portable.zip`) directly from [GitHub Releases](https://github.com/twasa/rust_file_manager/releases/latest) and verify its checksum against `SHA256SUMS.txt`.

### macOS

```bash
# Homebrew Cask (Apple Silicon & Intel)
brew install --cask twasa/tap/rust-file-manager
```

> **macOS Gatekeeper Note:** Releases are not yet notarized with an Apple Developer ID. If macOS blocks launching the app, install with `--no-quarantine` or clear the quarantine attribute via `xattr -cr "/Applications/Rust File Manager.app"`.

### Linux

Download the `.AppImage` (portable) or `.deb` package (Debian/Ubuntu) from [GitHub Releases](https://github.com/twasa/rust_file_manager/releases/latest).

---

## Key Features

### Performance & Core Architecture
- **Parallel Directory Scanning (`rayon`)**: Multi-threaded metadata inspection and file classification in Rust (`src-tauri/src/fs_ops.rs`) for millisecond-level listing of directories with tens of thousands of entries.
- **LRU Directory Cache & Live Watcher (`lru` + `notify`)**: 12-second TTL cache paired with OS filesystem watchers for instant tab switching and automatic invalidation on external changes.
- **Virtualized File List (`@tanstack/react-virtual`)**: Smooth scrolling for 100,000+ entries by rendering only visible rows.

### Asynchronous Transfer Queue & Safety
- **2 MB Chunked Streaming (`src-tauri/src/queue.rs`)**: Copies and cross-drive moves run in background worker queues without blocking the UI or exhausting memory.
- **Interactive Conflict Resolution**: Compare source and destination size/timestamps and choose to **Auto-Rename**, **Overwrite**, or **Skip** (with optional "remember choice").
- **Delete Confirmation Guardrails**: Safe recycle-bin deletion (`Delete`) and permanent deletion (`Shift+Delete`) with confirmation dialogs and keyboard shortcuts (`Enter` / `Esc`).
- **Floating Queue Popover**: Draggable status widget showing transfer throughput (MB/s), progress, conflict badges, and configurable history retention.

### Tabs, Archive Inspector & Navigation
- **Color Styles, Accent Colors & System Theme + Resizable Columns**: Switch between Dark, Light, and Follow System modes, choose from 12 curated surface color styles (`Slate`, `Neutral`, `Nord`, `Tokyo Night`, `Solarized`, `Catppuccin`, `Dracula`, `Synthwave`, `Everforest`, `Gruvbox`, `Rosé Pine`, `High Contrast`) with paired default accents, and customize the UI accent color (10 presets or any custom hex) from **Settings -> Appearance** (persisted in `settings.json`, with live `themeTokens` sync to external plugins), alongside clearly visible column dividers, drag-to-resize handles, and drag-to-reorder column headers in Details view.
- **Single-Pane Layout with Top Drive Bar, Unified Bookmarks Sidebar, Five View Modes & Dedicated Archive Inspector**: Keeps the main file list clean and focused alongside a toggleable **Top Drive Bar** directly above the tab strip (compact drive pills with 2px usage bars, free space, active-drive highlight, click-to-open-in-new-tab with automatic path deduplication, refresh button, and file drag-and-drop), a toggleable (`Ctrl+B`), horizontally resizable (`160–420px`, double-click to reset) **Unified Bookmarks Sidebar** combining a collapsible/hideable dynamic **Quick Access** system group with 1-level collapsible user **Bookmark Groups**, right-click context menus, inline rename, one-click **Sort A–Z / Z–A**, cross-group mouse drag-to-reorder, and `Ctrl/Cmd+Click` / Middle-Click new-tab navigation (persisted in `settings.json`), five per-tab file view modes (**Details**, **Compact List**, **Tiles**, **Medium Grid**, and **Large Thumbnails**), and a lightweight read-only Archive Pane next to the Preview Panel whenever an archive is inspected.
- **Color-Coded & Lockable Tabs (`Ctrl+L`)**: Assign tab colors, drag to reorder, and lock tabs to freeze their path (opening subfolders automatically in new deduplicated tabs).
- **Keyboard-First Navigation**: Arrow-key cursor movement, `Shift` range selection, `Home`/`End`/`PageUp`/`PageDown`, type-to-select quick jump, marquee rubber-band selection, and parent cursor memory when navigating up (`Backspace`).
- **System-Native Drag & Drop & OS Context Menu**: Drag files between tabs/bookmarks/drives, drag files in from Windows Explorer / macOS Finder / Linux file managers, drag files out to external apps, and open the OS native context menu via **System Context Menu...** or `Shift+Right-Click` (full Win32 Shell `IContextMenu` with third-party extensions on Windows; native AppKit `NSMenu` with Open With / Quick Look / Get Info / Reveal in Finder on macOS; hidden on Linux).

### Rich Preview Plugins & Batch Tools
- **Modular Built-in Preview Architecture (`plugins/`, `src/plugins/`, `src/utils/previewPolicy.ts`)**:
  - Compile-time bundled previewers (`builtin.*`) for **PDF** (`builtin.pdf`: magic-header `%PDF-` validation, zoom, rotate, password-protected PDFs), **Archive Browser & Previewer** (`builtin.archive`: selecting or opening `.zip`, `.cbz`, `.7z`, `.cb7`, `.rar`, `.cbr`, `.tar`, `.tar.gz`, and `.tgz` archives opens their virtual file list in a dedicated read-only Archive Pane beside the main file list, while any internal file—images, PDFs, audio/video with `Range` seeking, Markdown, source code/text, or installed external plugins—respects the same extension allow/exclude rules and size gates with **Force Load Preview**, streams in-memory via `rfm-archive://`, and supports **Open with System Default** via managed single-entry temp extraction, checksum calculation, password unlock, and Zip Slip/Zip Bomb guards), **Images/SVG** (`builtin.image`, with fullscreen lightbox & zoom/fit), **Audio/Video** (`builtin.media`), **Markdown** (`builtin.markdown`, rendered & raw), and **Source Code & Text** (`builtin.code`: explicit text/code extensions plus common extensionless files such as `Dockerfile`, `Makefile`, `LICENSE`, `.gitignore`, `.env`, with syntax highlighting & line numbers).
  - **Extension Gating & Zero-Freeze Large Text Streaming**: Auto-previews only enabled plugins and user-defined **Additional Allowed Extensions**, while **Excluded Extensions** override all plugins and skip reading automatically. Unknown extensions (such as `.efu`) never auto-read or freeze the UI and instead offer one-click **Preview as Plain Text (first 64 KB)** (with binary header guardrails) or quick allow/unexclude shortcuts.
  - **Safe 64 KB Chunked Text Loading & Debounce**: All text previews stream in UTF-8 boundary-safe **64 KB** chunks (`Load More +64 KB`), debounce rapid selection changes (`100 ms`), skip backend byte reads for Image/Audio/Video/PDF plugins, and enforce the configurable `maxPreviewSizeBytes` gate (default 5 MB) before any disk I/O — zero runtime `eval` in the main window.
  - **Sandboxed External Plugin Host (`rfm-plugin/v1`)**: Click **Install from ZIP** in **Settings → Plugins** to automatically validate, extract, upgrade, or uninstall standalone preview plugins (e.g., an Office/OpenOffice viewer) from a `.zip` / `.rfmp` archive — or drop folders directly into `<app_dir>/plugins/<plugin-id>/` and click **Reload External** without rebuilding the host app. External plugins run inside `<iframe sandbox="allow-scripts">` served via the path-traversal-guarded `rfm-plugin://` custom protocol with strict per-iframe CSP (`connect-src` restricted to plugin assets only, zero internet/Tauri IPC access) and communicate over the `rfm-plugin/v1` `postMessage` contract (zero-copy `ArrayBuffer` transfer, live dark/light theme & language sync, `notify`, and host-controlled `open-external`).
- **Properties / Details Dialog (`Alt+Enter`) & Checksum Verification**: Recursive folder size statistics, symlink targets, file attributes, and on-demand **SHA-256 / MD5** checksum calculation with live progress & cancellation, cross-tab in-memory caching, one-click copy, and an always-available target hash comparison box.
- **Batch Rename Tool (`Ctrl+Shift+R`)**: Search & replace (plain text & Regex capture groups), dynamic variables (`{date}`, `{name}`, `{ext}`), case transforms, zero-padded numbering, conflict preview, two-phase atomic execution, and one-click Undo.
- **Explicit Portable & Installed Modes**: Stores `settings.json` and `logs/` in standard OS user config directories (`%LOCALAPPDATA%\rust-file-manager` on Windows) by default to prevent `Downloads/` hijacking; place an empty `portable.flag` file beside the executable (bundled automatically in Portable ZIP & Scoop installs) or set `RFM_PORTABLE=1` to enable portable mode.

### Security & Diagnostics
- **Strict Content Security Policy (CSP) & Local-Only Asset Scope**: Enforces `script-src 'self'` (no `'unsafe-eval'`), `object-src 'none'`, `frame-src 'self' blob: rfm-plugin:`, and scopes custom protocols (`rfm-plugin://`, `rfm-archive://`) while excluding SMB/UNC network wildcards from `assetProtocol.scope` (`src-tauri/tauri.conf.json`).
- **Pure-Rust Safe Archive Engine (`zip` + `tar` + `flate2`)**: Extracts `.zip`, `.tar`, `.tar.gz`, and `.tgz` in-process without spawning external `tar` CLIs — blocking Zip Slip, Symlink/Hardlink Slip, CLI argument injection, Zip Bombs (entry & byte limits), and Windows reserved device names (`CON`, `PRN`, `NUL`, `COM1-9`, `LPT1-9`).
- **Command Injection Prevention**: All external process invocations pass arguments as arrays (`Command::new().args([...])`), never via shell string concatenation.
- **Structured JSONL Diagnostics (`src-tauri/src/logger.rs`)**: Rotating JSON Lines logs (`logs/rfm.jsonl`) with configurable log level (default `ERROR`), global panic hooks, corrupted config backup, and an in-app log viewer.

---

## Default Keyboard Shortcuts

All shortcuts are customizable in Settings.

| Action | Default Shortcut |
| :--- | :--- |
| Rename / Batch Rename (multi-select) | `F2` |
| Batch Rename Dialog | `Ctrl+Shift+R` |
| Copy / Cut / Paste | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Move to Trash / Permanent Delete | `Delete` / `Shift+Delete` |
| Properties / Details | `Alt+Enter` |
| New / Close / Lock Tab | `Ctrl+T` / `Ctrl+W` / `Ctrl+L` |
| Toggle Left Sidebar | `Ctrl+B` |
| New Folder | `Ctrl+Shift+N` |
| Toggle Transfer Queue | `Ctrl+Q` |
| Refresh (Bypass Cache) | `F5` |
| Toggle Hidden Files | `Ctrl+H` |
| Filter Current Directory | `Ctrl+F` |
| Navigate to Parent Directory | `Backspace` |
| Open Terminal in Current Directory | `` Ctrl+` `` |

---

## Project Structure

```text
rust_file_manager/
├── .github/workflows/       # CI checks (ci.yml) & multi-platform release builds (release.yml)
├── plugins/                 # Built-in modular preview components (compiled into the bundle)
├── scripts/                 # Cross-platform environment setup & release packaging scripts
├── src/                     # React 18 + TypeScript frontend
│   ├── components/          # FilePane, TabBar, PreviewPanel, QueueDrawer, Modals
│   ├── i18n/                # Localization (auto-detects OS locale: English / Traditional Chinese)
│   ├── plugins/             # Preview plugin registry & built-in previewers
│   ├── store/               # Zustand state management & settings persistence
│   └── utils/               # Keyboard navigation, marquee selection, type-ahead & formatters
└── src-tauri/               # Rust Tauri 2.x backend
    ├── src/                 # fs_ops, queue, batch_rename, system_ops, logger, models
    ├── Cargo.toml
    └── tauri.conf.json
```

---

## Development & Building from Source

### Prerequisites
- **Rust** (stable toolchain via `rustup`)
- **Node.js** (LTS 22+)
- **Platform build tools**:
  - Windows: Visual Studio C++ Build Tools + WebView2
  - Linux: `libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`
  - macOS: Xcode Command Line Tools

Cross-platform bootstrap scripts are available in `scripts/setup-dev-env.ps1` and `scripts/setup-dev-env.sh`.

### Run & Test Locally

```bash
# Install frontend dependencies
npm ci

# Start development window with hot-reload
npm run tauri dev

# Frontend build & unit tests
npm run build
npm test

# Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Automated Playwright + WebView2 CDP demo recording (Windows, requires ffmpeg)
npm run demo:record
```

`npm run demo:record` spins up an isolated portable sandbox with a clean sample workspace, drives all core features automatically via WebView2 CDP, and writes `demo-output/rust-file-manager-demo.mp4`, `demo-output/rust-file-manager-demo.gif`, and 10 full-resolution screenshots without touching your personal `settings.json`.

### Release Packaging

```powershell
# Windows (PowerShell 7+) — MSI installer & portable executable
./scripts/build-release.ps1
./scripts/build-release.ps1 -Target msi
./scripts/build-release.ps1 -PortableOnly
```

```bash
# Linux / macOS (Bash)
./scripts/build-release.sh
./scripts/build-release.sh --portable-only
```

Release artifacts and `SHA256SUMS.txt` are generated in `release-artifacts/`. Official releases are built transparently across Windows, Linux, and macOS (Intel & Apple Silicon) via [`.github/workflows/release.yml`](.github/workflows/release.yml).

---

## Code Signing Policy & Privacy

### Code Signing Policy
- **Build Transparency:** Official Windows release binaries and `.msi` installers are built reproducibly on GitHub-hosted Actions runners directly from tagged commits in this public repository.
- **Privacy & Network Guarantee:** This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
- **Team Roles:**
  - Maintainer / Author / Approver: William Wang (`@twasa`)
- **Signing & Integrity:** Official release artifacts are accompanied by `SHA256SUMS.txt` checksums for integrity verification. Public releases do not currently use a publicly trusted CA certificate (so Windows SmartScreen may show a warning on browser downloads); see [`CODE_SIGNING.md`](CODE_SIGNING.md) for verification instructions and local development signing details.

### Privacy Policy
Rust File Manager runs strictly locally and does not collect or transmit any personal data or telemetry. See [`PRIVACY.md`](PRIVACY.md) for the full Privacy Policy.

### License
This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for details.
