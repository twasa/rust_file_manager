import { describe, expect, it } from "vitest";
import {
  generateHomebrewCask,
  generateScoopManifest,
  generateWingetManifests,
  normalizeVersion,
  parseChecksums,
} from "./generate-package-manifests.mjs";

const SAMPLE_CHECKSUMS_TEXT = [
  "1111111111111111111111111111111111111111111111111111111111111111  Rust.File.Manager_0.8.1_macos_aarch64.dmg",
  "2222222222222222222222222222222222222222222222222222222222222222  Rust.File.Manager_0.8.1_linux_amd64.AppImage",
  "3333333333333333333333333333333333333333333333333333333333333333  Rust.File.Manager_0.8.1_linux_amd64.deb",
  "4444444444444444444444444444444444444444444444444444444444444444  Rust.File.Manager_0.8.1_macos_x64.dmg",
  "5555555555555555555555555555555555555555555555555555555555555555  Rust.File.Manager_0.8.1_win_x64.msi",
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  Rust.File.Manager_0.8.1_win_x64_portable.zip",
].join("\n");

describe("generate-package-manifests", () => {
  it("normalizes semver tags and rejects malformed versions", () => {
    expect(normalizeVersion("v0.8.1")).toBe("0.8.1");
    expect(normalizeVersion("0.8.1")).toBe("0.8.1");
    expect(() => normalizeVersion("invalid")).toThrow(/Invalid semantic version/);
  });

  it("parses SHA256SUMS.txt accurately", () => {
    const map = parseChecksums(SAMPLE_CHECKSUMS_TEXT);
    expect(map.size).toBe(6);
    expect(map.get("Rust.File.Manager_0.8.1_win_x64.msi")).toBe("5".repeat(64));
    expect(map.get("Rust.File.Manager_0.8.1_win_x64_portable.zip")).toBe("a".repeat(64));
  });

  it("generates a valid Scoop manifest with persist, rfm shim, shortcut, and autoupdate", () => {
    const checksums = parseChecksums(SAMPLE_CHECKSUMS_TEXT);
    const jsonText = generateScoopManifest({ version: "v0.8.1", checksums });
    const parsed = JSON.parse(jsonText);

    expect(parsed.version).toBe("0.8.1");
    expect(parsed.license).toBe("MIT");
    expect(parsed.architecture["64bit"].url).toBe(
      "https://github.com/twasa/rust_file_manager/releases/download/v0.8.1/Rust.File.Manager_0.8.1_win_x64_portable.zip"
    );
    expect(parsed.architecture["64bit"].hash).toBe("a".repeat(64));
    expect(parsed.bin).toEqual([["rust-file-manager.exe", "rfm"]]);
    expect(parsed.shortcuts).toEqual([["rust-file-manager.exe", "Rust File Manager"]]);
    expect(parsed.persist).toEqual(["settings.json", "logs", "data"]);
    expect(parsed.pre_install.join("\n")).toContain("portable.flag");
    expect(parsed.pre_install.join("\n")).toContain("settings.json");
  });

  it("generates a valid Homebrew Cask with arm64/intel hashes, zap trash, and Gatekeeper caveats", () => {
    const checksums = parseChecksums(SAMPLE_CHECKSUMS_TEXT);
    const rb = generateHomebrewCask({ version: "v0.8.1", checksums });

    expect(rb).toContain('cask "rust-file-manager" do');
    expect(rb).toContain('version "0.8.1"');
    expect(rb).toContain(`arm:   "${"1".repeat(64)}"`);
    expect(rb).toContain(`intel: "${"4".repeat(64)}"`);
    expect(rb).toContain('app "Rust File Manager.app"');
    expect(rb).toContain("xattr -cr");
    expect(rb).toContain("zap trash:");
  });

  it("generates all 4 WinGet 1.9.0 manifest files including en-US and zh-TW locales", () => {
    const checksums = parseChecksums(SAMPLE_CHECKSUMS_TEXT);
    const files = generateWingetManifests({
      version: "v0.8.1",
      checksums,
      productCode: "{12345678-1234-1234-1234-1234567890AB}",
      upgradeCode: "{ABCDEFAB-1234-1234-1234-1234567890AB}",
      releaseDate: "2026-12-04",
    });

    expect(Object.keys(files).sort()).toEqual([
      "twasa.RustFileManager.installer.yaml",
      "twasa.RustFileManager.locale.en-US.yaml",
      "twasa.RustFileManager.locale.zh-TW.yaml",
      "twasa.RustFileManager.yaml",
    ]);
    expect(files["twasa.RustFileManager.installer.yaml"]).toContain(
      `InstallerSha256: ${"5".repeat(64)}`
    );
    expect(files["twasa.RustFileManager.installer.yaml"]).toContain(
      "ProductCode: '{12345678-1234-1234-1234-1234567890AB}'"
    );
    expect(files["twasa.RustFileManager.installer.yaml"]).toContain(
      "UpgradeCode: '{ABCDEFAB-1234-1234-1234-1234567890AB}'"
    );
    expect(files["twasa.RustFileManager.locale.zh-TW.yaml"]).toContain("PackageLocale: zh-TW");
  });

  it("fails clearly if required checksum or MSI ProductCode is missing", () => {
    const empty = parseChecksums("");
    expect(() => generateScoopManifest({ version: "0.8.1", checksums: empty })).toThrow(
      /Missing SHA-256 entry/
    );
    const checksums = parseChecksums(SAMPLE_CHECKSUMS_TEXT);
    expect(() =>
      generateWingetManifests({ version: "0.8.1", checksums, productCode: "not-a-guid" })
    ).toThrow(/Invalid MSI ProductCode/);
  });
});
