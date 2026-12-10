import type { FileEntry } from "../types";
import type { PreviewPlugin } from "../plugins/types";

/**
 * Initial text preview byte cap (64 KiB) to guarantee instant IPC transfer
 * and smooth DOM rendering even for very large text/log/CSV/EFU files.
 */
export const INITIAL_TEXT_PREVIEW_BYTES = 64 * 1024;

/**
 * Incremental chunk size when clicking "Load More" (+64 KiB per click).
 */
export const TEXT_CHUNK_LOAD_BYTES = 64 * 1024;

/**
 * Selection debounce delay (ms) before triggering text file reads,
 * preventing IPC flooding while navigating rapidly with arrow keys.
 */
export const PREVIEW_DEBOUNCE_MS = 100;

/**
 * Explicit built-in extensions supported by the Code & Text Viewer plugin.
 * Deliberately excludes binary document formats (.doc, .docx, .xls, .xlsx, .ppt, .pptx, .pdf).
 */
export const CODE_PREVIEW_EXTENSIONS: readonly string[] = [
  "rs",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "jsonc",
  "toml",
  "yaml",
  "yml",
  "css",
  "scss",
  "sass",
  "less",
  "html",
  "htm",
  "xml",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "psm1",
  "psd1",
  "bat",
  "cmd",
  "py",
  "rb",
  "php",
  "go",
  "java",
  "kt",
  "kts",
  "cs",
  "swift",
  "c",
  "cpp",
  "cc",
  "cxx",
  "h",
  "hpp",
  "sql",
  "vue",
  "svelte",
  "astro",
  "txt",
  "log",
  "csv",
  "tsv",
  "ini",
  "conf",
  "cfg",
  "env",
  "properties",
  "gitignore",
  "gitattributes",
  "editorconfig",
  "dockerignore",
  "dockerfile",
  "makefile",
  "cmake",
  "gradle",
  "tf",
  "hcl",
  "md",
  "markdown",
  "mdown",
  "mkd",
];

const CODE_PREVIEW_EXT_SET = new Set(CODE_PREVIEW_EXTENSIONS);

/**
 * Well-known extensionless files and dotfiles that are safe plain-text files.
 */
export const BUILTIN_TEXT_FILENAMES = new Set<string>([
  "dockerfile",
  "makefile",
  "gnumakefile",
  "cmakelists.txt",
  "license",
  "licence",
  "readme",
  "changelog",
  "authors",
  "notice",
  "copying",
  "gemfile",
  "rakefile",
  "procfile",
  "vagrantfile",
  "justfile",
  "brewfile",
  ".gitignore",
  ".gitattributes",
  ".gitmodules",
  ".env",
  ".env.local",
  ".env.example",
  ".env.development",
  ".env.production",
  ".editorconfig",
  ".dockerignore",
  ".npmignore",
  ".npmrc",
  ".yarnrc",
  ".prettierrc",
  ".eslintrc",
  ".babelrc",
  ".browserslistrc",
]);

/**
 * Plain-text and structured data extensions that skip keyword regex highlighting
 * for faster rendering and cleaner readability.
 */
export const PLAIN_TEXT_NO_HIGHLIGHT_EXTENSIONS = new Set<string>([
  "txt",
  "log",
  "csv",
  "tsv",
  "efu",
  "nfo",
  "srt",
  "vtt",
  "sub",
]);

/**
 * Built-in plugins whose rendering depends on backend text preview content.
 * Media/Image/PDF plugins load via asset protocol directly and skip read_file_preview.
 */
export const TEXT_CONTENT_PLUGIN_IDS = new Set<string>([
  "builtin.code",
  "builtin.markdown",
]);

/**
 * Normalize a single extension input (e.g. " .EFU ", "*.log" -> "efu", "log").
 * Returns empty string if input is empty or contains invalid characters.
 */
export function normalizeExtension(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\*+/, "")
    .replace(/^\.+/, "")
    .trim();
  if (!cleaned) return "";
  if (!/^[a-z0-9][a-z0-9._+-]{0,31}$/.test(cleaned)) {
    return "";
  }
  return cleaned;
}

/**
 * Parse and deduplicate an extension list from either an array or a delimiter-separated string.
 */
export function normalizeExtensionList(input: string[] | string): string[] {
  const rawItems = Array.isArray(input)
    ? input
    : input.split(/[\s,;]+/);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawItems) {
    if (typeof item !== "string") continue;
    const norm = normalizeExtension(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }
  return result;
}

/**
 * Check whether an entry is supported by the built-in Code & Text viewer.
 */
export function isBuiltinCodeOrTextEntry(entry: FileEntry): boolean {
  if (entry.isDir) return false;
  const ext = normalizeExtension(entry.extension || "");
  if (ext && CODE_PREVIEW_EXT_SET.has(ext)) {
    return true;
  }
  const lowerName = (entry.name || "").trim().toLowerCase();
  return BUILTIN_TEXT_FILENAMES.has(lowerName);
}

export function pluginRequiresTextRead(plugin: PreviewPlugin | null): boolean {
  if (!plugin) return true;
  return TEXT_CONTENT_PLUGIN_IDS.has(plugin.id);
}

export type PreviewDecision =
  | { status: "directory" }
  | { status: "excluded"; ext: string }
  | { status: "unlisted"; ext: string }
  | {
      status: "size_exceeded";
      plugin: PreviewPlugin | null;
      needsTextRead: boolean;
      matchedByCustomAllowed: boolean;
    }
  | {
      status: "auto_preview";
      plugin: PreviewPlugin | null;
      needsTextRead: boolean;
      matchedByCustomAllowed: boolean;
    };

export interface EvaluatePreviewPolicyOptions {
  matchedPlugin: PreviewPlugin | null;
  maxPreviewSizeBytes: number;
  allowedExtensions: string[];
  excludedExtensions: string[];
}

/**
 * Pure policy evaluator that determines whether a selected entry should be auto-previewed,
 * gated by extension/exclusion rules, or gated by max preview file size — before any I/O occurs.
 */
export function evaluatePreviewPolicy(
  entry: FileEntry,
  options: EvaluatePreviewPolicyOptions
): PreviewDecision {
  if (entry.isDir || entry.kind === "directory") {
    return { status: "directory" };
  }

  const ext = normalizeExtension(entry.extension || "");
  const excludedSet = new Set(normalizeExtensionList(options.excludedExtensions));
  if (ext && excludedSet.has(ext)) {
    return { status: "excluded", ext };
  }

  const allowedSet = new Set(normalizeExtensionList(options.allowedExtensions));
  const matchedByCustomAllowed = Boolean(ext && allowedSet.has(ext));

  if (!options.matchedPlugin && !matchedByCustomAllowed) {
    return { status: "unlisted", ext };
  }

  const needsTextRead = options.matchedPlugin
    ? pluginRequiresTextRead(options.matchedPlugin)
    : true;

  if (
    entry.size > options.maxPreviewSizeBytes &&
    !options.matchedPlugin?.bypassSizeLimit
  ) {
    return {
      status: "size_exceeded",
      plugin: options.matchedPlugin,
      needsTextRead,
      matchedByCustomAllowed,
    };
  }

  return {
    status: "auto_preview",
    plugin: options.matchedPlugin,
    needsTextRead,
    matchedByCustomAllowed,
  };
}
