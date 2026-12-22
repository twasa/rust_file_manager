import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { chromium } from "playwright-core";
import { createDemoSettings, createDemoWorkspace } from "./demo-fixture.mjs";

function parseArgs(argv) {
  const opts = {
    exe: "",
    outDir: path.resolve(process.cwd(), "demo-output"),
    port: 9222,
    lang: "en",
    captions: true,
    keepSandbox: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--exe" && argv[i + 1]) opts.exe = argv[++i];
    else if (arg === "--out" && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (arg === "--port" && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (arg === "--lang" && argv[i + 1]) opts.lang = argv[++i];
    else if (arg === "--no-captions") opts.captions = false;
    else if (arg === "--keep-sandbox") opts.keepSandbox = true;
  }
  return opts;
}

function resolveExecutable(explicitExe) {
  const candidates = [
    explicitExe,
    path.resolve(process.cwd(), "src-tauri/target/release/rust-file-manager.exe"),
    path.resolve(process.cwd(), "src-tauri/target/release/rfm.exe"),
    "C:/Program Files/Rust File Manager/rust-file-manager.exe",
    path.join(os.homedir(), "RFM/rfm.exe"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Could not locate Rust File Manager release binary. Pass --exe <path> or build with "npm run tauri build -- --no-bundle". Checked:\n${candidates.join("\n")}`
  );
}

async function waitForCdpEndpoint(port, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  const url = `http://127.0.0.1:${port}/json/version`;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for WebView2 CDP endpoint at ${url}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function setCaption(page, enabled, title, badge = "") {
  if (!enabled) return;
  await page.evaluate(
    ({ titleText, badgeText }) => {
      let el = document.getElementById("__rfm_demo_caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "__rfm_demo_caption";
        Object.assign(el.style, {
          position: "fixed",
          bottom: "36px",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: "99999",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "10px 18px",
          borderRadius: "999px",
          background: "rgba(15, 23, 42, 0.92)",
          border: "1px solid rgba(59, 130, 246, 0.55)",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
          color: "#f8fafc",
          fontFamily: "Segoe UI, system-ui, sans-serif",
          fontSize: "14px",
          fontWeight: "600",
          letterSpacing: "0.01em",
          pointerEvents: "none",
          backdropFilter: "blur(8px)",
          transition: "opacity 180ms ease",
        });
        document.body.appendChild(el);
      }
      if (!titleText) {
        el.style.opacity = "0";
        return;
      }
      el.style.opacity = "1";
      el.innerHTML = badgeText
        ? `<span>${titleText}</span><span style="padding:2px 8px;border-radius:6px;background:rgba(59,130,246,0.22);border:1px solid rgba(96,165,250,0.45);color:#93c5fd;font-family:Consolas,monospace;font-size:12px;">${badgeText}</span>`
        : `<span>${titleText}</span>`;
    },
    { titleText: title, badgeText: badge }
  );
}

async function clearCaption(page, enabled) {
  if (!enabled) return;
  await page.evaluate(() => {
    const el = document.getElementById("__rfm_demo_caption");
    if (el) el.remove();
  });
}

async function clickRowByName(page, paneId, fileName, options = {}) {
  const pane = page.locator(`[data-pane-id="${paneId}"]`);
  const row = pane.locator(`[data-file-row="true"]`, { hasText: fileName }).first();
  await row.waitFor({ state: "visible", timeout: 10000 });
  if (options.doubleClick) {
    await row.dblclick();
  } else if (options.rightClick) {
    await row.click({ button: "right" });
  } else if (options.ctrl) {
    await row.click({ modifiers: ["Control"] });
  } else {
    await row.click();
  }
}

function encodeVideoWithFfmpeg(frames, framesDir, outDir) {
  if (frames.length < 2) {
    console.warn("Not enough screencast frames captured to encode video.");
    return { mp4Path: null, gifPath: null };
  }

  const concatPath = path.join(framesDir, "frames.ffconcat");
  const lines = ["ffconcat version 1.0"];
  for (let i = 0; i < frames.length; i++) {
    const current = frames[i];
    const next = frames[i + 1];
    // Clamp per-frame duration between 33ms and 2.5s for crisp, steady playback
    let duration = next ? next.timestamp - current.timestamp : 0.8;
    if (!Number.isFinite(duration) || duration <= 0.02) duration = 0.05;
    if (duration > 2.5) duration = 2.5;
    lines.push(`file '${current.file.replace(/\\/g, "/")}'`);
    lines.push(`duration ${duration.toFixed(4)}`);
  }
  // Repeat last frame per ffmpeg concat demuxer spec
  lines.push(`file '${frames[frames.length - 1].file.replace(/\\/g, "/")}'`);
  fs.writeFileSync(concatPath, `${lines.join("\n")}\n`, "utf8");

  const mp4Path = path.join(outDir, "rust-file-manager-demo.mp4");
  const gifPath = path.join(outDir, "rust-file-manager-demo.gif");

  // Encode MP4 (H.264 yuv420p, GitHub/browser compatible, even dimensions)
  const mp4Res = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatPath,
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=24",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "20",
      "-preset",
      "medium",
      "-movflags",
      "+faststart",
      mp4Path,
    ],
    { stdio: "pipe" }
  );

  if (mp4Res.status !== 0) {
    console.error("ffmpeg MP4 failed:", mp4Res.stderr?.toString("utf8"));
    return { mp4Path: null, gifPath: null };
  }

  // Encode compact high-quality GIF (width 1120px, 12fps, 2-pass palette filter)
  const gifRes = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      mp4Path,
      "-vf",
      "fps=12,scale=1120:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
      gifPath,
    ],
    { stdio: "pipe" }
  );

  if (gifRes.status !== 0) {
    console.warn("ffmpeg GIF failed:", gifRes.stderr?.toString("utf8"));
    return { mp4Path, gifPath: null };
  }

  return { mp4Path, gifPath };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const sourceExe = resolveExecutable(opts.exe);

  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rfm-demo-sandbox-"));
  const sandboxAppDir = path.join(sandboxRoot, "app");
  const sandboxWebViewDir = path.join(sandboxAppDir, "data", "webview");
  const framesDir = path.join(sandboxRoot, "frames");
  const screenshotsDir = path.join(opts.outDir, "screenshots");

  fs.mkdirSync(sandboxAppDir, { recursive: true });
  fs.mkdirSync(sandboxWebViewDir, { recursive: true });
  fs.mkdirSync(framesDir, { recursive: true });
  fs.mkdirSync(screenshotsDir, { recursive: true });

  // 1. Create clean demo workspace & isolated portable app copy
  const demoPaths = createDemoWorkspace(sandboxRoot);
  const sandboxExe = path.join(sandboxAppDir, "rust-file-manager.exe");
  fs.copyFileSync(sourceExe, sandboxExe);

  const settings = createDemoSettings(demoPaths, opts.lang);
  fs.writeFileSync(
    path.join(sandboxAppDir, "settings.json"),
    JSON.stringify(settings, null, 2),
    "utf8"
  );

  console.log(`Source binary : ${sourceExe}`);
  console.log(`Demo workspace: ${demoPaths.demoRoot}`);
  console.log(`Output folder : ${opts.outDir}`);

  // 2. Launch isolated Portable Tauri app with WebView2 CDP enabled
  const appProc = spawn(sandboxExe, [], {
    cwd: sandboxAppDir,
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: sandboxWebViewDir,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${opts.port}`,
    },
    stdio: "ignore",
  });

  let browser = null;
  let cdp = null;
  const frames = [];

  try {
    await waitForCdpEndpoint(opts.port);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${opts.port}`);

    // Wait for main app page
    let page = null;
    for (let i = 0; i < 40; i++) {
      for (const ctx of browser.contexts()) {
        for (const p of ctx.pages()) {
          if (p.url().includes("tauri.localhost") || p.url().startsWith("http")) {
            page = p;
            break;
          }
        }
        if (page) break;
      }
      if (page) break;
      await sleep(250);
    }

    if (!page) {
      throw new Error("Connected to WebView2 CDP, but no application page was found.");
    }

    // Wait until DemoWorkspace directory entries finish loading
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "README.md",
    }).waitFor({ state: "visible", timeout: 15000 });
    await sleep(600);

    // 3. Start real-time CDP screencast recording
    cdp = await page.context().newCDPSession(page);
    let frameIndex = 0;
    cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
      try {
        const idx = frameIndex++;
        const filePath = path.join(framesDir, `frame_${String(idx).padStart(5, "0")}.png`);
        fs.writeFileSync(filePath, Buffer.from(data, "base64"));
        frames.push({
          file: filePath,
          timestamp: metadata.timestamp || Date.now() / 1000,
        });
      } finally {
        cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      }
    });

    await cdp.send("Page.startScreencast", {
      format: "png",
      quality: 95,
      maxWidth: 1440,
      maxHeight: 900,
      everyNthFrame: 1,
    });

    const captureShot = async (filename) => {
      await clearCaption(page, opts.captions);
      await sleep(120);
      await page.screenshot({ path: path.join(screenshotsDir, filename) });
    };

    // === SCENE 1: Overview + Markdown & SVG Preview ===
    await setCaption(page, opts.captions, "1. High-Performance Virtualized List & Markdown Preview");
    await clickRowByName(page, "left", "README.md");
    await sleep(1300);
    await captureShot("01-overview-markdown-preview.png");

    await setCaption(page, opts.captions, "1b. Built-in Vector / Image Preview Plugin");
    await clickRowByName(page, "left", "app-banner.svg");
    await sleep(1200);
    await captureShot("02-svg-image-preview.png");

    // === SCENE 2: Type-to-Select & Code Preview ===
    await setCaption(page, opts.captions, "2. Type-to-Select Jump & Syntax-Highlighted Code Preview", "Type + Enter");
    await page.keyboard.type("02");
    await sleep(700);
    await page.keyboard.press("Enter");
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "main.rs",
    }).waitFor({ state: "visible", timeout: 10000 });
    await sleep(400);
    await clickRowByName(page, "left", "main.rs");
    await sleep(1300);
    await captureShot("03-code-preview-navigation.png");

    // === SCENE 3: Parent Navigation Cursor Memory (v0.7.1) ===
    await setCaption(page, opts.captions, "3. Parent Navigation Cursor Memory", "Backspace");
    await page.keyboard.press("Backspace");
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "02_SourceCode",
    }).waitFor({ state: "visible", timeout: 10000 });
    await sleep(1300);
    await captureShot("04-parent-cursor-memory.png");

    // === SCENE 4: Locked Tab & Auto-New Tab ===
    await setCaption(page, opts.captions, "4. Lock Tab & Auto-Open Subfolder in New Tab", "Ctrl+L");
    await page.keyboard.press("Control+l");
    await sleep(900);
    await clickRowByName(page, "left", "03_MediaAssets", { doubleClick: true });
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "photo_01.svg",
    }).waitFor({ state: "visible", timeout: 10000 });
    await sleep(1000);

    // === SCENE 5: Grid View ===
    await setCaption(page, opts.captions, "5. Visual Grid View Mode", "Grid View");
    await page.locator('[data-testid="view-mode-grid"]').first().click();
    await sleep(1200);
    await captureShot("05-grid-view-locked-tabs.png");
    // Return to details view for batch rename
    await page.locator('[data-testid="view-mode-details"]').first().click();
    await sleep(600);

    // === SCENE 6: Batch Rename Tool & Live Conflict Preview ===
    await setCaption(page, opts.captions, "6. Multi-Select Regex & Sequence Batch Rename", "Ctrl+A · Ctrl+Shift+R");
    await page.keyboard.press("Control+a");
    await sleep(400);
    await page.keyboard.press("Control+Shift+R");
    const searchInput = page.locator('[data-testid="batch-rename-find"]').first();
    await searchInput.waitFor({ state: "visible", timeout: 8000 });
    await searchInput.fill("photo_");
    const replaceInput = page.locator('[data-testid="batch-rename-replace"]').first();
    await replaceInput.fill("showcase_");
    await sleep(1300);
    await captureShot("06-batch-rename-preview.png");
    const applyRenameBtn = page.locator('[data-testid="batch-rename-apply"]').first();
    await applyRenameBtn.click();
    await sleep(1200);

    // === SCENE 7: Multi-Select Batch Bookmarking ===
    await setCaption(page, opts.captions, "7. Multi-Select Batch Bookmarking", "Ctrl+Click + Right-Click");
    // Switch back to the locked DemoWorkspace tab
    await page.locator('[data-tab-path]', { hasText: "DemoWorkspace" }).first().click();
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "01_Architecture",
    }).waitFor({ state: "visible", timeout: 10000 });
    await sleep(400);
    await clickRowByName(page, "left", "01_Architecture");
    await clickRowByName(page, "left", "04_Documents", { ctrl: true });
    await sleep(400);
    await clickRowByName(page, "left", "04_Documents", { rightClick: true });
    await sleep(900);
    const batchBookmarkItem = page.locator('[data-context-action="bookmark_selected_dirs"]').first();
    if (await batchBookmarkItem.isVisible()) {
      await batchBookmarkItem.click();
      await sleep(1100);
    }
    await captureShot("07-batch-bookmarks.png");

    // === SCENE 8: Details / Properties & Checksums ===
    await setCaption(page, opts.captions, "8. Properties & Cryptographic Checksums (MD5 / SHA-256 / CRC32)", "Alt+Enter");
    await clickRowByName(page, "left", "04_Documents", { doubleClick: true });
    await page.locator('[data-pane-id="left"] [data-file-row="true"]', {
      hasText: "archive-bundle.bin",
    }).waitFor({ state: "visible", timeout: 10000 });
    await clickRowByName(page, "left", "archive-bundle.bin");
    await sleep(300);
    await page.keyboard.press("Alt+Enter");
    const checksumTab = page.locator('[data-testid="details-tab-checksum"]').first();
    await checksumTab.waitFor({ state: "visible", timeout: 8000 });
    await checksumTab.click();
    await sleep(1400);
    await captureShot("08-details-checksums.png");
    await page.keyboard.press("Escape");
    await sleep(500);

    // === SCENE 9: Dual-Pane Commander Mode & Background Transfer Queue ===
    await setCaption(page, opts.captions, "9. Dual-Pane Commander Mode & Chunked Transfer Queue", "F6 · Ctrl+C / Ctrl+V");
    await page.keyboard.press("F6");
    await page.locator('[data-pane-id="right"]').waitFor({ state: "visible", timeout: 8000 });
    await sleep(700);
    await clickRowByName(page, "left", "archive-bundle.bin");
    await page.keyboard.press("Control+c");
    await sleep(400);
    await page.locator('[data-pane-id="right"]').click();
    await sleep(300);
    await page.keyboard.press("Control+v");
    await sleep(1600);
    await captureShot("09-dual-pane-transfer-queue.png");

    // === SCENE 10: Settings & Micro-Kernel Plugin Manager ===
    await setCaption(page, opts.captions, "10. Appearance, i18n & Micro-Kernel Plugin Architecture", "Settings");
    const settingsBtn = page.locator('[data-testid="toolbar-settings"]').first();
    await settingsBtn.click();
    await sleep(900);
    const pluginsTab = page.locator('[data-testid="settings-tab-plugins"]').first();
    if (await pluginsTab.isVisible()) {
      await pluginsTab.click();
      await sleep(1100);
    }
    await captureShot("10-settings-plugins.png");
    await page.keyboard.press("Escape");
    await sleep(500);

    // Hold final frame cleanly
    await setCaption(page, opts.captions, "Rust File Manager — Fast, Local, Open Source (MIT)");
    await sleep(1400);

    await cdp.send("Page.stopScreencast");
    await sleep(300);
    console.log(`Captured ${frames.length} screencast frames & 10 full-resolution screenshots.`);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (appProc && !appProc.killed) {
      appProc.kill();
      if (process.platform === "win32" && appProc.pid) {
        spawnSync("taskkill", ["/PID", String(appProc.pid), "/T", "/F"], { stdio: "ignore" });
      }
    }
  }

  // 4. Assemble MP4 & GIF with ffmpeg
  const { mp4Path, gifPath } = encodeVideoWithFfmpeg(frames, framesDir, opts.outDir);

  // 5. Clean up temporary sandbox directory
  if (!opts.keepSandbox) {
    await sleep(500);
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  } else {
    console.log(`Sandbox preserved at: ${sandboxRoot}`);
  }

  console.log("\n=== Demo Recording Complete ===");
  if (mp4Path) console.log(`MP4 Video   : ${mp4Path}`);
  if (gifPath) console.log(`GIF Preview : ${gifPath}`);
  console.log(`Screenshots : ${screenshotsDir}`);
}

main().catch((err) => {
  console.error("Demo recording failed:", err);
  process.exit(1);
});
