import fs from "node:fs";
import path from "node:path";

function toPosixPath(p) {
  return p.replace(/\\/g, "/");
}

function makeBannerSvg(title, subtitle, accentA, accentB) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${accentA}"/>
      <stop offset="100%" stop-color="${accentB}"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" rx="24" fill="url(#bg)"/>
  <circle cx="800" cy="110" r="140" fill="${accentA}" opacity="0.16"/>
  <circle cx="170" cy="450" r="160" fill="${accentB}" opacity="0.14"/>
  <rect x="72" y="84" width="12" height="120" rx="6" fill="url(#accent)"/>
  <text x="108" y="142" fill="#f8fafc" font-family="Segoe UI, system-ui, sans-serif" font-size="46" font-weight="700">${title}</text>
  <text x="108" y="192" fill="#94a3b8" font-family="Segoe UI, system-ui, sans-serif" font-size="22">${subtitle}</text>
  <rect x="72" y="255" width="816" height="200" rx="16" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
  <text x="104" y="308" fill="#38bdf8" font-family="Consolas, monospace" font-size="20">rayon::par_iter()   // Parallel metadata &amp; directory scanning</text>
  <text x="104" y="348" fill="#34d399" font-family="Consolas, monospace" font-size="20">lru + notify        // 12s smart cache with live FS watcher</text>
  <text x="104" y="388" fill="#c084fc" font-family="Consolas, monospace" font-size="20">2 MB chunked queue  // Non-blocking background copy &amp; move</text>
  <text x="104" y="428" fill="#fbbf24" font-family="Consolas, monospace" font-size="20">100% local &amp; offline // Zero telemetry, modular plugins</text>
</svg>
`;
}

function makePhotoCardSvg(label, hueA, hueB, metric) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${hueA}"/>
      <stop offset="100%" stop-color="${hueB}"/>
    </linearGradient>
  </defs>
  <rect width="800" height="520" rx="20" fill="url(#g)"/>
  <rect x="44" y="44" width="712" height="432" rx="16" fill="rgba(2,6,23,0.42)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
  <circle cx="640" cy="140" r="68" fill="rgba(255,255,255,0.16)"/>
  <path d="M90 390 L240 250 L360 340 L500 205 L710 390 Z" fill="rgba(255,255,255,0.22)"/>
  <text x="84" y="130" fill="#ffffff" font-family="Segoe UI, system-ui, sans-serif" font-size="40" font-weight="700">${label}</text>
  <text x="84" y="176" fill="rgba(248,250,252,0.88)" font-family="Consolas, monospace" font-size="22">${metric}</text>
</svg>
`;
}

/**
 * Create a clean, self-contained demo workspace with realistic folders and files
 * covering Markdown, Rust source code, TOML/JSON, SVG graphics, and a binary archive
 * for demonstrating every Rust File Manager capability without exposing private paths.
 *
 * @param {string} baseDir
 * @returns {{ demoRoot: string, transferTarget: string, sourceCodeDir: string, mediaAssetsDir: string, documentsDir: string }}
 */
export function createDemoWorkspace(baseDir) {
  const demoRoot = path.join(baseDir, "DemoWorkspace");
  const archDir = path.join(demoRoot, "01_Architecture");
  const srcDir = path.join(demoRoot, "02_SourceCode");
  const mediaDir = path.join(demoRoot, "03_MediaAssets");
  const docsDir = path.join(demoRoot, "04_Documents");
  const targetDir = path.join(demoRoot, "05_TransferTarget");

  for (const dir of [archDir, srcDir, mediaDir, docsDir, targetDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Root files
  fs.writeFileSync(
    path.join(demoRoot, "README.md"),
    `# Rust File Manager — Live Demo

Welcome to **Rust File Manager**, a high-performance desktop file manager built with **Rust**, **Tauri 2**, and **React 18**.

## Highlights Shown in This Demo
- [x] Parallel Rust directory scanning (\`rayon\`) & LRU cache
- [x] Keyboard-first navigation & parent cursor restoration (\`Backspace\`)
- [x] Lockable color-coded tabs (\`Ctrl+L\`) with automatic deduplication
- [x] Batch bookmarking & multi-select Regex batch rename (\`Ctrl+Shift+R\`)
- [x] Built-in Markdown, Code, SVG/Image & PDF preview plugins
- [x] Dual-Pane commander mode (\`F6\`) & chunked background transfer queue

\`\`\`rust
// Zero-copy metadata inspection across tens of thousands of entries
let entries: Vec<FileEntry> = raw_entries.into_par_iter().filter_map(parse_entry).collect();
\`\`\`
`,
    "utf8"
  );

  fs.writeFileSync(
    path.join(demoRoot, "Cargo.toml"),
    `[package]
name = "demo-workspace"
version = "0.7.1"
edition = "2021"

[dependencies]
rayon = "1.10"
lru = "0.12"
notify = "6.1"
tokio = { version = "1", features = ["full"] }
`,
    "utf8"
  );

  fs.writeFileSync(
    path.join(demoRoot, "app-banner.svg"),
    makeBannerSvg(
      "Rust File Manager",
      "Cross-Platform High-Performance Commander · Tauri 2 + Rust",
      "#3b82f6",
      "#10b981"
    ),
    "utf8"
  );

  // 01_Architecture
  fs.writeFileSync(
    path.join(archDir, "system-diagram.svg"),
    makeBannerSvg(
      "Micro-Kernel Plugin Host",
      "Virtualized UI · Rayon FS Engine · 2 MB Chunked Queue",
      "#8b5cf6",
      "#06b6d4"
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(archDir, "overview.md"),
    `# Architecture Overview

## Core Modules
1. **\`fs_ops.rs\`**: Parallel metadata scanning with 12-second TTL LRU cache and live filesystem watcher.
2. **\`queue.rs\`**: Background worker thread streaming 2 MB chunks with conflict resolution.
3. **\`batch_rename.rs\`**: Two-phase atomic batch rename with conflict preview and one-click undo.
`,
    "utf8"
  );

  // 02_SourceCode
  fs.writeFileSync(
    path.join(srcDir, "main.rs"),
    `use rayon::prelude::*;
use std::path::Path;
use std::time::Instant;

/// Scans a directory in parallel and classifies entries by kind.
pub fn scan_directory_parallel(dir: &Path) -> Result<usize, std::io::Error> {
    let started = Instant::now();
    let entries: Vec<_> = std::fs::read_dir(dir)?
        .filter_map(Result::ok)
        .collect();

    let total_bytes: u64 = entries
        .par_iter()
        .filter_map(|e| e.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum();

    println!(
        "Scanned {} items ({} bytes) in {:?}",
        entries.len(),
        total_bytes,
        started.elapsed()
    );
    Ok(entries.len())
}
`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(srcDir, "transfer_queue.rs"),
    `pub const CHUNK_SIZE_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone)]
pub enum ConflictStrategy {
    Ask,
    AutoRename,
    Overwrite,
    Skip,
}

pub fn format_throughput(bytes: u64, elapsed_ms: u64) -> String {
    if elapsed_ms == 0 {
        return "0.0 MB/s".to_string();
    }
    let mb_per_sec = (bytes as f64 / (1024.0 * 1024.0)) / (elapsed_ms as f64 / 1000.0);
    format!("{:.1} MB/s", mb_per_sec)
}
`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(srcDir, "config.toml"),
    `[cache]
capacity = 128
ttl_seconds = 12

[transfer]
chunk_size_mb = 2
conflict_strategy = "ask"

[preview]
max_size_mb = 5
`,
    "utf8"
  );

  // 03_MediaAssets (targets for Grid View & Batch Rename)
  fs.writeFileSync(
    path.join(mediaDir, "photo_01.svg"),
    makePhotoCardSvg("Alpine Dawn", "#1d4ed8", "#0ea5e9", "RAW · 4096x2730 · SVG Demo"),
    "utf8"
  );
  fs.writeFileSync(
    path.join(mediaDir, "photo_02.svg"),
    makePhotoCardSvg("Emerald Ridge", "#047857", "#14b8a6", "RAW · 4096x2730 · SVG Demo"),
    "utf8"
  );
  fs.writeFileSync(
    path.join(mediaDir, "photo_03.svg"),
    makePhotoCardSvg("Amber Horizon", "#b45309", "#f97316", "RAW · 4096x2730 · SVG Demo"),
    "utf8"
  );
  fs.writeFileSync(
    path.join(mediaDir, "photo_04.svg"),
    makePhotoCardSvg("Aurora Violet", "#6d28d9", "#ec4899", "RAW · 4096x2730 · SVG Demo"),
    "utf8"
  );

  // 04_Documents (including a deterministic 4 MB binary file for Checksum & Transfer Queue demos)
  fs.writeFileSync(
    path.join(docsDir, "release-notes.md"),
    `# Release v0.7.1 Highlights

- **Parent Cursor Memory**: Returning from a subfolder keeps your cursor and scroll position centered on the exited folder.
- **Batch Bookmarking**: Select multiple folders and bookmark them in one click.
- **Automated SHA-256 Checksums**: Every release publishes verified \`SHA256SUMS.txt\`.
`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(docsDir, "benchmark-report.json"),
    JSON.stringify(
      {
        directoryEntries: 50000,
        coldScanMs: 42,
        lruCacheHitMs: 0,
        virtualizedRenderFps: 60,
        chunkSizeMb: 2,
      },
      null,
      2
    ),
    "utf8"
  );
  // Deterministic 4 MB payload (fast to write, shows real checksum & chunked transfer)
  const chunk = Buffer.alloc(64 * 1024, 0x5a);
  const fd = fs.openSync(path.join(docsDir, "archive-bundle.bin"), "w");
  try {
    for (let i = 0; i < 64; i++) {
      fs.writeSync(fd, chunk);
    }
  } finally {
    fs.closeSync(fd);
  }

  // 05_TransferTarget
  fs.writeFileSync(
    path.join(targetDir, "README.txt"),
    "Destination directory for Dual-Pane copy & background transfer queue showcase.\n",
    "utf8"
  );

  return {
    demoRoot: toPosixPath(demoRoot),
    transferTarget: toPosixPath(targetDir),
    sourceCodeDir: toPosixPath(srcDir),
    mediaAssetsDir: toPosixPath(mediaDir),
    documentsDir: toPosixPath(docsDir),
  };
}

/**
 * Generate a clean, isolated portable settings.json pointing exclusively to the demo workspace.
 *
 * @param {{ demoRoot: string, transferTarget: string, sourceCodeDir: string, mediaAssetsDir: string }} paths
 * @param {"en" | "zh-TW"} language
 */
export function createDemoSettings(paths, language = "en") {
  const leftTabId = "tab_demo_left_1";
  const rightTabId = "tab_demo_right_1";

  return {
    language,
    dualPaneEnabled: false,
    showHiddenFiles: false,
    showPreviewPanel: true,
    previewPanelWidth: 420,
    maxPreviewSizeBytes: 5 * 1024 * 1024,
    confirmDelete: true,
    conflictStrategy: "ask",
    queueRetention: {
      maxCount: 100,
      maxAgeDays: 7,
    },
    logFormat: "json",
    logLevel: "error",
    bookmarks: [
      { label: "DemoWorkspace", path: paths.demoRoot },
      { label: "02_SourceCode", path: paths.sourceCodeDir },
      { label: "03_MediaAssets", path: paths.mediaAssetsDir },
    ],
    fontSettings: {
      fontFamily:
        "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft JhengHei', sans-serif",
      fontSizePx: 14,
      uiFontSizePx: 14,
      rowHeightPx: 34,
    },
    panes: {
      left: {
        activeTabId: leftTabId,
        tabs: [
          {
            id: leftTabId,
            title: "DemoWorkspace",
            path: paths.demoRoot,
            history: [paths.demoRoot],
            historyIndex: 0,
            color: "#3b82f6",
            locked: false,
            sortField: "name",
            sortDirection: "asc",
            viewMode: "details",
            filterQuery: "",
            selectedPaths: [],
            lastSelectedPath: null,
          },
        ],
      },
      right: {
        activeTabId: rightTabId,
        tabs: [
          {
            id: rightTabId,
            title: "05_TransferTarget",
            path: paths.transferTarget,
            history: [paths.transferTarget],
            historyIndex: 0,
            color: "#10b981",
            locked: false,
            sortField: "name",
            sortDirection: "asc",
            viewMode: "details",
            filterQuery: "",
            selectedPaths: [],
            lastSelectedPath: null,
          },
        ],
      },
    },
  };
}
