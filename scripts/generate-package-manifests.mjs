import fs from "node:fs";
import path from "node:path";

const DEFAULT_REPO = "twasa/rust_file_manager";

/**
 * Parse a standard `SHA256SUMS.txt` file ("<sha256>  <filename>") into a Map<filename, sha256Lower>.
 */
export function parseChecksums(text) {
  const map = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (match) {
      map.set(match[2].trim(), match[1].toLowerCase());
    }
  }
  return map;
}

export function normalizeVersion(tagOrVersion) {
  const cleaned = String(tagOrVersion || "").trim().replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(cleaned)) {
    throw new Error(`Invalid semantic version: "${tagOrVersion}"`);
  }
  return cleaned;
}

export function findChecksum(checksums, expectedFilename) {
  const hash = checksums.get(expectedFilename);
  if (!hash) {
    throw new Error(
      `Missing SHA-256 entry for "${expectedFilename}". Available: ${[...checksums.keys()].join(", ")}`
    );
  }
  return hash;
}

/**
 * Generate Scoop manifest JSON for `twasa/scoop-bucket` (`bucket/rust-file-manager.json`).
 */
export function generateScoopManifest({ version, checksums, repo = DEFAULT_REPO }) {
  const ver = normalizeVersion(version);
  const zipName = `Rust.File.Manager_${ver}_win_x64_portable.zip`;
  const hash = findChecksum(checksums, zipName);

  const manifest = {
    version: ver,
    description:
      "Cross-platform high-performance file manager built with Rust and Tauri 2.x",
    homepage: `https://github.com/${repo}`,
    license: "MIT",
    architecture: {
      "64bit": {
        url: `https://github.com/${repo}/releases/download/v${ver}/${zipName}`,
        hash,
      },
    },
    bin: [["rust-file-manager.exe", "rfm"]],
    shortcuts: [["rust-file-manager.exe", "Rust File Manager"]],
    pre_install: [
      "if (!(Test-Path \"$dir\\portable.flag\")) {",
      "    Set-Content -Path \"$dir\\portable.flag\" -Value '' -Encoding Ascii",
      "}",
      "if (!(Test-Path \"$persist_dir\\settings.json\")) {",
      "    Set-Content -Path \"$dir\\settings.json\" -Value '{}' -Encoding Ascii",
      "}",
    ],
    persist: ["settings.json", "logs", "data"],
    checkver: {
      github: `https://github.com/${repo}`,
    },
    autoupdate: {
      architecture: {
        "64bit": {
          url: `https://github.com/${repo}/releases/download/v$version/Rust.File.Manager_$version_win_x64_portable.zip`,
        },
      },
      hash: {
        url: `https://github.com/${repo}/releases/download/v$version/SHA256SUMS.txt`,
      },
    },
  };

  return `${JSON.stringify(manifest, null, 4)}\n`;
}

/**
 * Generate Homebrew Cask Ruby file for `twasa/homebrew-tap` (`Casks/rust-file-manager.rb`).
 */
export function generateHomebrewCask({ version, checksums, repo = DEFAULT_REPO }) {
  const ver = normalizeVersion(version);
  const armSha = findChecksum(checksums, `Rust.File.Manager_${ver}_macos_aarch64.dmg`);
  const intelSha = findChecksum(checksums, `Rust.File.Manager_${ver}_macos_x64.dmg`);

  return `cask "rust-file-manager" do
  arch arm: "aarch64", intel: "x64"

  version "${ver}"
  sha256 arm:   "${armSha}",
         intel: "${intelSha}"

  url "https://github.com/${repo}/releases/download/v#{version}/Rust.File.Manager_#{version}_macos_#{arch}.dmg"
  name "Rust File Manager"
  desc "Cross-platform high-performance file manager built with Rust and Tauri 2"
  homepage "https://github.com/${repo}"

  livecheck do
    url :url
    strategy :github_latest
  end

  app "Rust File Manager.app"

  zap trash: [
    "~/Library/Application Support/io.github.twasa.rustfilemanager",
    "~/Library/Caches/io.github.twasa.rustfilemanager",
    "~/Library/Preferences/io.github.twasa.rustfilemanager.plist",
    "~/Library/Saved Application State/io.github.twasa.rustfilemanager.savedState",
  ]

  caveats <<~EOS
    Rust File Manager is currently not notarized with an Apple Developer ID.
    If macOS Gatekeeper blocks opening the app, install with --no-quarantine or run:
      xattr -cr "/Applications/Rust File Manager.app"
  EOS
end
`;
}

/**
 * Generate multi-file WinGet 1.9.0 manifests for `microsoft/winget-pkgs` (`twasa.RustFileManager`).
 */
export function generateWingetManifests({
  version,
  checksums,
  productCode,
  upgradeCode,
  releaseDate,
  repo = DEFAULT_REPO,
  packageId = "twasa.RustFileManager",
}) {
  const ver = normalizeVersion(version);
  const msiName = `Rust.File.Manager_${ver}_win_x64.msi`;
  const sha256Upper = findChecksum(checksums, msiName).toUpperCase();
  const normalizedProductCode = String(productCode || "").trim();
  if (!/^\{[0-9A-Fa-f-]{36}\}$/.test(normalizedProductCode)) {
    throw new Error(
      `Invalid MSI ProductCode GUID: "${productCode}". Expected format "{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}".`
    );
  }
  const dateStr = releaseDate || new Date().toISOString().slice(0, 10);
  const releaseUrl = `https://github.com/${repo}/releases/tag/v${ver}`;
  const installerUrl = `https://github.com/${repo}/releases/download/v${ver}/${msiName}`;

  const versionYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.1.9.0.schema.json

PackageIdentifier: ${packageId}
PackageVersion: ${ver}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: 1.9.0
`;

  const appsAndFeaturesEntry = [
    `  - DisplayName: Rust File Manager`,
    `    Publisher: William Wang`,
    `    DisplayVersion: ${ver}`,
    `    ProductCode: '${normalizedProductCode}'`,
    ...(upgradeCode && /^\{[0-9A-Fa-f-]{36}\}$/.test(upgradeCode.trim())
      ? [`    UpgradeCode: '${upgradeCode.trim()}'`]
      : []),
  ].join("\n");

  const installerYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.1.9.0.schema.json

PackageIdentifier: ${packageId}
PackageVersion: ${ver}
InstallerLocale: en-US
Platform:
  - Windows.Desktop
MinimumOSVersion: 10.0.17763.0
InstallerType: wix
Scope: machine
InstallModes:
  - interactive
  - silent
  - silentWithProgress
UpgradeBehavior: install
ProductCode: '${normalizedProductCode}'
ReleaseDate: ${dateStr}
AppsAndFeaturesEntries:
${appsAndFeaturesEntry}
Installers:
  - Architecture: x64
    InstallerUrl: ${installerUrl}
    InstallerSha256: ${sha256Upper}
ManifestType: installer
ManifestVersion: 1.9.0
`;

  const localeEnYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.defaultLocale.1.9.0.schema.json

PackageIdentifier: ${packageId}
PackageVersion: ${ver}
PackageLocale: en-US
Publisher: William Wang
PublisherUrl: https://github.com/twasa
PublisherSupportUrl: https://github.com/${repo}/issues
Author: William Wang
PackageName: Rust File Manager
PackageUrl: https://github.com/${repo}
License: MIT
LicenseUrl: https://github.com/${repo}/blob/main/LICENSE
ShortDescription: Cross-platform high-performance desktop file manager built with Rust and Tauri 2.
Description: >-
  Rust File Manager is a fast, 100% local desktop file manager built with Rust, Tauri 2, and React.
  It features parallel directory scanning, virtualized file lists, LRU caching with live filesystem watchers,
  dual-pane commander mode, lockable color-coded tabs, background chunked transfer queues,
  regex batch renaming, cryptographic checksums, and modular preview plugins.
Moniker: rust-file-manager
Tags:
  - file-manager
  - file-explorer
  - dual-pane
  - rust
  - tauri
  - open-source
ReleaseNotesUrl: ${releaseUrl}
ManifestType: defaultLocale
ManifestVersion: 1.9.0
`;

  const localeZhTwYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.locale.1.9.0.schema.json

PackageIdentifier: ${packageId}
PackageVersion: ${ver}
PackageLocale: zh-TW
Publisher: William Wang
PublisherUrl: https://github.com/twasa
PublisherSupportUrl: https://github.com/${repo}/issues
Author: William Wang
PackageName: Rust File Manager
PackageUrl: https://github.com/${repo}
License: MIT
LicenseUrl: https://github.com/${repo}/blob/main/LICENSE
ShortDescription: 以 Rust 與 Tauri 2 打造的高效能跨平台桌面檔案管理員。
Description: >-
  Rust File Manager 是一款 100% 本機執行、零遙測的高效能桌面檔案管理員，
  內建平行目錄掃描、虛擬化列表、雙欄指揮官模式、鎖定彩色分頁、背景分段傳輸佇列、
  正則批次改名、雜湊校驗碼與微核心預覽外掛系統。
ReleaseNotesUrl: ${releaseUrl}
ManifestType: locale
ManifestVersion: 1.9.0
`;

  return {
    [`${packageId}.yaml`]: versionYaml,
    [`${packageId}.installer.yaml`]: installerYaml,
    [`${packageId}.locale.en-US.yaml`]: localeEnYaml,
    [`${packageId}.locale.zh-TW.yaml`]: localeZhTwYaml,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith("--")) {
      const name = key.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[name] = val;
    }
  }
  return args;
}

const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isMainModule) {
  const opts = parseCliArgs(process.argv.slice(2));
  const target = opts.target;
  const version = opts.version;
  const checksumsFile = opts.checksums;
  const outPath = opts.out;
  const repo = opts.repo || DEFAULT_REPO;

  if (!target || !version || !checksumsFile || !outPath) {
    console.error(
      "Usage: node scripts/generate-package-manifests.mjs --target <scoop|homebrew|winget> --version <X.Y.Z> --checksums <SHA256SUMS.txt> --out <file-or-dir> [--product-code <GUID>] [--upgrade-code <GUID>] [--release-date <YYYY-MM-DD>]"
    );
    process.exit(1);
  }

  const checksums = parseChecksums(fs.readFileSync(checksumsFile, "utf8"));

  if (target === "scoop") {
    const content = generateScoopManifest({ version, checksums, repo });
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, content, "utf8");
    console.log(`Generated Scoop manifest: ${outPath}`);
  } else if (target === "homebrew") {
    const content = generateHomebrewCask({ version, checksums, repo });
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, content, "utf8");
    console.log(`Generated Homebrew Cask: ${outPath}`);
  } else if (target === "winget") {
    const files = generateWingetManifests({
      version,
      checksums,
      productCode: opts["product-code"],
      upgradeCode: opts["upgrade-code"],
      releaseDate: opts["release-date"],
      repo,
    });
    fs.mkdirSync(outPath, { recursive: true });
    for (const [filename, content] of Object.entries(files)) {
      const fullPath = path.join(outPath, filename);
      fs.writeFileSync(fullPath, content, "utf8");
      console.log(`Generated WinGet manifest: ${fullPath}`);
    }
  } else {
    console.error(`Unknown --target "${target}". Expected scoop, homebrew, or winget.`);
    process.exit(1);
  }
}
