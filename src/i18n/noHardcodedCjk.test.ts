import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(__dirname, "../..");
const CJK_REGEX = /[\u4e00-\u9fff]/;

function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "target" || entry.name === "dist") {
        continue;
      }
      walkFiles(fullPath, exts, out);
    } else if (exts.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

function stripTsComments(source: string): Array<{ lineNumber: number; code: string }> {
  // Replace multi-line JSX and block comments while preserving line count
  const withoutBlock = source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, ""))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ""));

  return withoutBlock.split(/\r?\n/).map((line, idx) => {
    // Preserve URL schemes (http://, https://, file://, queue://) before stripping // comments
    const code = line
      .replace(/([a-zA-Z]+):\/\//g, "$1:__SLASHSLASH__")
      .replace(/\/\/.*$/, "")
      .replace(/__SLASHSLASH__/g, "//");
    return { lineNumber: idx + 1, code };
  });
}

describe("i18n guardrail: zero hardcoded CJK strings outside zh-TW locale", () => {
  it("contains no hardcoded CJK strings in src/ or plugins/ source code", () => {
    const files = [
      ...walkFiles(path.join(REPO_ROOT, "src"), /\.(ts|tsx)$/),
      ...walkFiles(path.join(REPO_ROOT, "plugins"), /\.(ts|tsx)$/),
    ].filter((filePath) => {
      const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
      if (rel === "src/i18n/locales/zh-TW.ts") return false;
      if (/\.test\.(ts|tsx)$/.test(rel)) return false;
      return true;
    });

    const violations: string[] = [];

    for (const filePath of files) {
      const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
      const content = fs.readFileSync(filePath, "utf8");
      for (const { lineNumber, code } of stripTsComments(content)) {
        // Explicit allowlist: native name of Traditional Chinese in language selector
        const cleaned = code.replace(/繁體中文/g, "");
        if (CJK_REGEX.test(cleaned)) {
          violations.push(`${rel}:${lineNumber}: ${code.trim()}`);
        }
      }
    }

    expect(
      violations,
      `Found hardcoded CJK strings outside src/i18n/locales/zh-TW.ts:\n${violations.join("\n")}`
    ).toEqual([]);
  });

  it("contains no hardcoded CJK strings in Rust backend non-test code", () => {
    const rustFiles = walkFiles(path.join(REPO_ROOT, "src-tauri/src"), /\.rs$/);
    const violations: string[] = [];

    for (const filePath of rustFiles) {
      const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
      const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
      let inTestModule = false;
      lines.forEach((line, idx) => {
        if (line.includes("#[cfg(test)]")) {
          inTestModule = true;
        }
        if (inTestModule) return;
        const code = line
          .replace(/([a-zA-Z]+):\/\//g, "$1:__SLASHSLASH__")
          .replace(/\/\/.*$/, "")
          .replace(/__SLASHSLASH__/g, "//");
        if (CJK_REGEX.test(code)) {
          violations.push(`${rel}:${idx + 1}: ${code.trim()}`);
        }
      });
    }

    expect(
      violations,
      `Found hardcoded CJK strings in Rust backend code:\n${violations.join("\n")}`
    ).toEqual([]);
  });

  it("enforces hardened Tauri CSP and excludes UNC wildcards from assetProtocol scope", () => {
    const tauriConfPath = path.join(REPO_ROOT, "src-tauri/tauri.conf.json");
    const conf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
    const csp: string = conf.app?.security?.csp ?? "";
    const scope: string[] = conf.app?.security?.assetProtocol?.scope ?? [];

    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("object-src 'none';");
    expect(csp).toContain(
      "frame-src 'self' blob: rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost;"
    );
    expect(scope.some((pattern) => pattern.startsWith("\\\\"))).toBe(false);
  });
});
