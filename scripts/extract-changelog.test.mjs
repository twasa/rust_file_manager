import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_RELEASE_SUMMARY,
  buildReleaseBody,
  extractChangelogSection,
} from "./extract-changelog.mjs";

const SAMPLE_CHANGELOG = `# Changelog

## [Unreleased]

### Added
- Pending work

## [0.7.1] - 2026-12-01

### Fixed
- **Parent cursor fix**: Restored cursor selection after returning from child directory.
  - Added stale-listing guard.

## [0.7.0] - 2026-12-01

### Added
- **Batch bookmarking**: Bookmark multiple selected folders at once.
`;

describe("extract-changelog", () => {
  it("extracts the exact section for a v-prefixed tag", () => {
    const section = extractChangelogSection(SAMPLE_CHANGELOG, "v0.7.1");
    expect(section).toContain("### Fixed");
    expect(section).toContain("Parent cursor fix");
    expect(section).toContain("Added stale-listing guard.");
    expect(section).not.toContain("Batch bookmarking");
    expect(section).not.toContain("Pending work");
  });

  it("extracts the exact section for a bare semver string and CRLF line endings", () => {
    const crlfChangelog = SAMPLE_CHANGELOG.replace(/\n/g, "\r\n");
    const section = extractChangelogSection(crlfChangelog, "0.7.0");
    expect(section).toBe(
      "### Added\n- **Batch bookmarking**: Bookmark multiple selected folders at once."
    );
  });

  it("returns null when the version is missing from CHANGELOG.md", () => {
    expect(extractChangelogSection(SAMPLE_CHANGELOG, "v9.9.9")).toBeNull();
  });

  it("builds formatted release body with changelog notes and installer summary", () => {
    const body = buildReleaseBody(SAMPLE_CHANGELOG, "v0.7.1");
    expect(body).toContain("### Fixed");
    expect(body).toContain("Parent cursor fix");
    expect(body).toContain(DEFAULT_RELEASE_SUMMARY);
  });

  it("falls back to default release summary when version is absent", () => {
    const body = buildReleaseBody(SAMPLE_CHANGELOG, "v9.9.9");
    expect(body).toBe(DEFAULT_RELEASE_SUMMARY);
  });

  it("successfully extracts real v0.7.1 and v0.7.0 notes from repository CHANGELOG.md", () => {
    const repoChangelog = fs.readFileSync(
      path.resolve(process.cwd(), "CHANGELOG.md"),
      "utf8"
    );
    const notes071 = extractChangelogSection(repoChangelog, "v0.7.1");
    const notes070 = extractChangelogSection(repoChangelog, "v0.7.0");
    expect(notes071).toContain("### Fixed");
    expect(notes070).toContain("### Added");
  });
});
