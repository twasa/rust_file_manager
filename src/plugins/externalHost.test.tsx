// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { PreviewPanel } from "../components/PreviewPanel";
import { useAppStore } from "../store/useAppStore";
import * as api from "../api";
import { pluginRegistry } from "./registry";
import "./builtin";
import {
  applyExternalPluginScanResult,
  installExternalPluginFromDialog,
  uninstallExternalPlugin,
} from "./externalHost";
import { EXTERNAL_PLUGIN_PROTOCOL } from "./ExternalPluginFrame";
import type { ExternalPluginDescriptor, FileEntry } from "../types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  convertFileSrc: (p: string) => `asset://localhost/${p}`,
}));

const officeDescriptor: ExternalPluginDescriptor = {
  id: "rfm.preview.office",
  name: "Office Document Previewer",
  version: "1.0.0",
  description: "Preview Word, Excel, PowerPoint, and OpenOffice documents",
  author: "Community",
  category: "viewer",
  apiVersion: 1,
  entry: "index.html",
  entryUrl: "rfm-plugin://localhost/rfm.preview.office/index.html",
  extensions: [".docx", ".xlsx", ".xls", ".ods", ".pptx", ".odt", ".odp"],
  defaultEnabled: true,
  bypassSizeLimit: false,
  maxFileSizeBytes: 10 * 1024 * 1024,
  rootDir: "/plugins/rfm.preview.office",
};

const createEntry = (
  name: string,
  extension: string,
  kind: FileEntry["kind"],
  size = 4096
): FileEntry => ({
  name,
  path: `/docs/${name}`,
  isDir: false,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size,
  modifiedMs: 1_700_000_000_000,
  createdMs: 1_700_000_000_000,
  extension,
  kind,
});

describe("External Plugin Host & Sandboxed Iframe Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().setLanguage("en");
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
  });

  afterEach(() => {
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
    cleanup();
  });

  it("registers external plugins without overwriting builtin plugins and cleans up on reload", () => {
    applyExternalPluginScanResult({
      pluginsDir: "/plugins",
      plugins: [
        officeDescriptor,
        {
          ...officeDescriptor,
          id: "builtin.image",
          name: "Spoofed Builtin",
        },
      ],
      errors: [],
    });

    // Builtin image plugin must remain intact
    const imagePlugin = pluginRegistry.getPlugin("builtin.image");
    expect(imagePlugin?.source).not.toBe("external");
    expect(imagePlugin?.name).not.toBe("Spoofed Builtin");

    // External office plugin matches Office & OpenOffice extensions
    for (const ext of ["docx", "xlsx", "xls", "ods", "pptx", "odt", "odp"]) {
      const entry = createEntry(`sample.${ext}`, ext, "document");
      expect(pluginRegistry.findMatchingPlugin(entry, {})?.id).toBe(
        "rfm.preview.office"
      );
    }

    // Respects user disable toggle in pluginsConfig
    const docxEntry = createEntry("report.docx", "docx", "document");
    expect(
      pluginRegistry.findMatchingPlugin(docxEntry, {
        "rfm.preview.office": false,
      })
    ).toBeNull();

    // Reloading with empty list removes external plugins while preserving all builtins
    applyExternalPluginScanResult({ pluginsDir: "/plugins", plugins: [], errors: [] });
    expect(pluginRegistry.getPlugin("rfm.preview.office")).toBeUndefined();
    expect(pluginRegistry.getPlugin("builtin.image")).toBeDefined();
    expect(pluginRegistry.getPlugin("builtin.pdf")).toBeDefined();
    expect(pluginRegistry.getPlugin("builtin.archive")).toBeDefined();
  });

  it("renders sandboxed iframe, transfers ArrayBuffer on ready, and handles notify/open-external", async () => {
    applyExternalPluginScanResult({
      pluginsDir: "/plugins",
      plugins: [officeDescriptor],
      errors: [],
    });

    const sampleBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => sampleBytes,
    } as Response);
    const readTextSpy = vi.spyOn(api, "apiReadFilePreview");
    const openItemSpy = vi.spyOn(api, "apiOpenItem").mockResolvedValue(undefined);
    const onNotify = vi.fn();

    const docxEntry = createEntry("quarterly.docx", "docx", "document", 2048);

    render(
      <PreviewPanel
        selectedEntries={[docxEntry]}
        currentDirPath="/docs"
        onNotify={onNotify}
      />
    );

    const iframe = await screen.findByTestId("external-plugin-iframe");
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("src")).toBe(officeDescriptor.entryUrl);
    expect(readTextSpy).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith("asset://localhost//docs/quarterly.docx");
    });

    // Mock contentWindow.postMessage on the iframe and simulate plugin ready handshake
    const postMessageMock = vi.fn();
    const fakeContentWindow = { postMessage: postMessageMock } as unknown as Window;
    Object.defineProperty(iframe, "contentWindow", {
      value: fakeContentWindow,
      configurable: true,
    });

    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeContentWindow,
        data: { protocol: EXTERNAL_PLUGIN_PROTOCOL, type: "ready" },
      })
    );

    await waitFor(() => {
      expect(postMessageMock).toHaveBeenCalledTimes(1);
    });

    const [payload, targetOrigin, transferables] = postMessageMock.mock.calls[0];
    expect(targetOrigin).toBe("*");
    expect(payload.protocol).toBe(EXTERNAL_PLUGIN_PROTOCOL);
    expect(payload.type).toBe("render");
    expect(payload.file.name).toBe("quarterly.docx");
    expect(payload.file.extension).toBe("docx");
    expect(payload.buffer).toBeInstanceOf(ArrayBuffer);
    expect(transferables).toEqual([payload.buffer]);

    // Simulate plugin requesting notify & open-external
    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeContentWindow,
        data: {
          protocol: EXTERNAL_PLUGIN_PROTOCOL,
          type: "notify",
          message: "Sheet copied",
        },
      })
    );
    expect(onNotify).toHaveBeenCalledWith("Sheet copied");

    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeContentWindow,
        data: {
          protocol: EXTERNAL_PLUGIN_PROTOCOL,
          type: "open-external",
        },
      })
    );
    expect(openItemSpy).toHaveBeenCalledWith("/docs/quarterly.docx");
  });

  it("blocks oversized files before fetch when exceeding plugin maxFileSizeBytes", async () => {
    applyExternalPluginScanResult({
      pluginsDir: "/plugins",
      plugins: [{ ...officeDescriptor, bypassSizeLimit: true, maxFileSizeBytes: 1024 }],
      errors: [],
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const openItemSpy = vi.spyOn(api, "apiOpenItem").mockResolvedValue(undefined);
    const hugeDocx = createEntry("huge.docx", "docx", "document", 4096);

    render(
      <PreviewPanel
        selectedEntries={[hugeDocx]}
        currentDirPath="/docs"
        onNotify={vi.fn()}
      />
    );

    expect(
      await screen.findByText(/exceeds this external plugin's limit/i)
    ).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Open with System Default"));
    expect(openItemSpy).toHaveBeenCalledWith("/docs/huge.docx");
  });

  it("installs and uninstalls an external plugin through the host helpers", async () => {
    vi.spyOn(api, "apiInstallExternalPluginWithDialog").mockResolvedValue({
      installed: officeDescriptor,
      replaced: false,
      scan: {
        pluginsDir: "/plugins",
        plugins: [officeDescriptor],
        errors: [],
      },
    });
    vi.spyOn(api, "apiUninstallExternalPlugin").mockResolvedValue({
      pluginsDir: "/plugins",
      plugins: [],
      errors: [],
    });

    const installed = await installExternalPluginFromDialog();
    expect(installed?.installed.id).toBe("rfm.preview.office");
    expect(pluginRegistry.getPlugin("rfm.preview.office")).toBeDefined();

    await uninstallExternalPlugin("rfm.preview.office");
    expect(pluginRegistry.getPlugin("rfm.preview.office")).toBeUndefined();
  });
});
