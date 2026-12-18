import React from "react";
import type { FileEntry, FilePreviewData } from "../types";

export type PreviewNavigationAction = -1 | 1 | "first" | "last";

export interface PreviewPluginProps {
  entry: FileEntry;
  previewData: FilePreviewData | null;
  onNotify: (msg: string) => void;
  onNavigatePreview?: (action: PreviewNavigationAction) => void;
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  hasMore?: boolean;
  contentUrl?: string | null;
  contentLoading?: boolean;
  contentError?: string | null;
}

export interface PreviewPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  category: "viewer" | "tool";
  defaultEnabled: boolean;
  supports: (entry: FileEntry) => boolean;
  component: React.ComponentType<PreviewPluginProps>;
  extensions?: string[];
  bypassSizeLimit?: boolean;
  source?: "builtin" | "external";
  author?: string;
  entryUrl?: string;
  maxFileSizeBytes?: number;
}

export interface PluginRegistryState {
  plugins: PreviewPlugin[];
  register: (plugin: PreviewPlugin) => void;
  unregister: (id: string) => void;
  replaceExternalPlugins: (externalPlugins: PreviewPlugin[]) => void;
  getPlugin: (id: string) => PreviewPlugin | undefined;
  findMatchingPlugin: (
    entry: FileEntry,
    enabledMap: Record<string, boolean>
  ) => PreviewPlugin | null;
  getAllPlugins: () => PreviewPlugin[];
  subscribe: (listener: () => void) => () => void;
  getVersion: () => number;
}
