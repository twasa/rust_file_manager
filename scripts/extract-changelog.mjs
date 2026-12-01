import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

export const DEFAULT_RELEASE_SUMMARY =
  "Cross-platform installers and portable binaries for Windows (.msi), Linux (.deb/.rpm/.AppImage), and macOS (.dmg/.app).";

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extract the markdown body for a specific version section from a Keep-a-Changelog file.
 * Supports both "v0.7.1" and "0.7.1" inputs and CRLF/LF line endings.
 *
 * @param {string} changelogText
 * @param {string} rawVersion
 * @returns {string | null}
 */
export function extractChangelogSection(changelogText, rawVersion) {
  if (!changelogText || !rawVersion) return null;

  const cleanVersion = String(rawVersion).trim().replace(/^v/i, "");
  if (!cleanVersion) return null;

  const lines = changelogText.replace(/\r\n/g, "\n").split("\n");
  const headerPattern = new RegExp(
    `^##\\s+\\[${escapeRegExp(cleanVersion)}\\](?:\\s+-\\s+.*)?\\s*$`,
    "i"
  );

  const startIndex = lines.findIndex((line) => headerPattern.test(line));
  if (startIndex === -1) return null;

  const sectionLines = [];
  for (let i = startIndex + 1; i < lines.length; i++) {
    if (/^##\s+\[/.test(lines[i])) {
      break;
    }
    sectionLines.push(lines[i]);
  }

  const body = sectionLines.join("\n").trim();
  return body.length > 0 ? body : null;
}

/**
 * Build the GitHub Release body from CHANGELOG.md with a clean fallback when the version is missing.
 *
 * @param {string} changelogText
 * @param {string} rawVersion
 * @returns {string}
 */
export function buildReleaseBody(changelogText, rawVersion) {
  const section = extractChangelogSection(changelogText, rawVersion);
  if (!section) {
    return DEFAULT_RELEASE_SUMMARY;
  }
  return `${section}\n\n---\n\n${DEFAULT_RELEASE_SUMMARY}`;
}

function runCli(argv) {
  let version = "";
  let changelogPath = path.resolve(process.cwd(), "CHANGELOG.md");
  let writeGithubOutput = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--changelog" && argv[i + 1]) {
      changelogPath = path.resolve(process.cwd(), argv[++i]);
    } else if (arg === "--github-output") {
      writeGithubOutput = true;
    } else if (!arg.startsWith("-") && !version) {
      version = arg;
    }
  }

  if (!version) {
    console.error(
      "Usage: node scripts/extract-changelog.mjs <tag-or-version> [--changelog path] [--github-output]"
    );
    process.exit(1);
  }

  let changelogText = "";
  if (fs.existsSync(changelogPath)) {
    changelogText = fs.readFileSync(changelogPath, "utf8");
  }

  const body = buildReleaseBody(changelogText, version);

  if (writeGithubOutput && process.env.GITHUB_OUTPUT) {
    const delimiter = `RELEASE_NOTES_${crypto.randomBytes(8).toString("hex")}`;
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `body<<${delimiter}\n${body}\n${delimiter}\n`,
      "utf8"
    );
  } else {
    process.stdout.write(`${body}\n`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  runCli(process.argv.slice(2));
}
