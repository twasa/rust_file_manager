import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDemoSettings, createDemoWorkspace } from "./demo-fixture.mjs";

describe("demo-fixture", () => {
  it("creates a complete, privacy-free demo workspace and portable settings", () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "rfm-fixture-test-"));
    try {
      const paths = createDemoWorkspace(tmpBase);

      expect(fs.existsSync(path.join(paths.demoRoot, "README.md"))).toBe(true);
      expect(fs.existsSync(path.join(paths.demoRoot, "app-banner.svg"))).toBe(true);
      expect(fs.existsSync(path.join(paths.sourceCodeDir, "main.rs"))).toBe(true);
      expect(fs.existsSync(path.join(paths.mediaAssetsDir, "photo_04.svg"))).toBe(true);

      const binStat = fs.statSync(path.join(paths.documentsDir, "archive-bundle.bin"));
      expect(binStat.size).toBe(4 * 1024 * 1024);

      const settings = createDemoSettings(paths, "en");
      expect(settings.language).toBe("en");
      expect(settings.panes.left.tabs[0].path).toBe(paths.demoRoot);
      expect(settings.panes.right.tabs[0].path).toBe(paths.transferTarget);
      expect(settings.bookmarks.map((b) => b.label)).toEqual([
        "DemoWorkspace",
        "02_SourceCode",
        "03_MediaAssets",
      ]);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
