import React, { useSyncExternalStore } from "react";
import {
  apiInstallExternalPluginWithDialog,
  apiListExternalPlugins,
  apiReloadExternalPlugins,
  apiUninstallExternalPlugin,
} from "../api";
import { normalizeExtension } from "../utils/previewPolicy";
import type {
  ExternalPluginDescriptor,
  ExternalPluginInstallResult,
  ExternalPluginScanResult,
  FileEntry,
} from "../types";
import type { PreviewPlugin, PreviewPluginProps } from "./types";
import { pluginRegistry } from "./registry";
import { ExternalPluginFrame } from "./ExternalPluginFrame";

let currentScanResult: ExternalPluginScanResult = {
  pluginsDir: "",
  plugins: [],
  errors: [],
};

const scanListeners = new Set<() => void>();

function setScanResult(next: ExternalPluginScanResult): void {
  currentScanResult = next;
  for (const listener of scanListeners) {
    listener();
  }
}

export function subscribeExternalPluginScan(listener: () => void): () => void {
  scanListeners.add(listener);
  return () => {
    scanListeners.delete(listener);
  };
}

export function getExternalPluginScanResult(): ExternalPluginScanResult {
  return currentScanResult;
}

export function useExternalPluginScanResult(): ExternalPluginScanResult {
  return useSyncExternalStore(
    subscribeExternalPluginScan,
    getExternalPluginScanResult
  );
}

export function descriptorToPreviewPlugin(
  descriptor: ExternalPluginDescriptor
): PreviewPlugin {
  const extSet = new Set(
    descriptor.extensions
      .map((ext) => normalizeExtension(ext))
      .filter((ext) => ext.length > 0)
  );

  const BoundFrame: React.FC<PreviewPluginProps> = (props) =>
    React.createElement(ExternalPluginFrame, { ...props, descriptor });
  BoundFrame.displayName = `ExternalPlugin(${descriptor.id})`;

  return {
    id: descriptor.id,
    name: descriptor.name,
    description: descriptor.description,
    version: descriptor.version,
    category: descriptor.category === "tool" ? "tool" : "viewer",
    defaultEnabled: descriptor.defaultEnabled,
    extensions: descriptor.extensions,
    bypassSizeLimit: descriptor.bypassSizeLimit,
    source: "external",
    author: descriptor.author,
    entryUrl: descriptor.entryUrl,
    maxFileSizeBytes: descriptor.maxFileSizeBytes,
    supports: (entry: FileEntry) => {
      if (entry.isDir) return false;
      const ext = normalizeExtension(entry.extension || "");
      return Boolean(ext && extSet.has(ext));
    },
    component: BoundFrame,
  };
}

export function applyExternalPluginScanResult(
  scan: ExternalPluginScanResult
): ExternalPluginScanResult {
  const wrapped = scan.plugins.map(descriptorToPreviewPlugin);
  pluginRegistry.replaceExternalPlugins(wrapped);
  setScanResult(scan);
  return scan;
}

export async function loadExternalPlugins(): Promise<ExternalPluginScanResult> {
  try {
    const scan = await apiListExternalPlugins();
    return applyExternalPluginScanResult(scan);
  } catch {
    return currentScanResult;
  }
}

export async function reloadExternalPlugins(): Promise<ExternalPluginScanResult> {
  const scan = await apiReloadExternalPlugins();
  return applyExternalPluginScanResult(scan);
}

export async function installExternalPluginFromDialog(): Promise<ExternalPluginInstallResult | null> {
  const result = await apiInstallExternalPluginWithDialog();
  if (!result) return null;
  applyExternalPluginScanResult(result.scan);
  return result;
}

export async function uninstallExternalPlugin(
  pluginId: string
): Promise<ExternalPluginScanResult> {
  const scan = await apiUninstallExternalPlugin(pluginId);
  return applyExternalPluginScanResult(scan);
}
