import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  useAppStore,
  enableConfigAutoSave,
  disableConfigAutoSave,
  isConfigAutoSaveEnabled,
  saveSettingsToFile,
  flushAutoSave,
  normalizeTabPath,
  findDirectChildPath,
} from "./useAppStore";
import type { FileEntry } from "../types";

describe("useAppStore delete confirmation and settings", () => {
  beforeEach(() => {
    disableConfigAutoSave();
    useAppStore.getState().resetToFactoryDefaults();
  });

  afterEach(() => {
    disableConfigAutoSave();
  });

  it("defaults confirmDelete to true and pendingDeletePrompt to null", () => {
    const state = useAppStore.getState();
    expect(state.confirmDelete).toBe(true);
    expect(state.pendingDeletePrompt).toBeNull();
  });

  it("can toggle confirmDelete", () => {
    useAppStore.getState().setConfirmDelete(false);
    expect(useAppStore.getState().confirmDelete).toBe(false);

    useAppStore.getState().setConfirmDelete(true);
    expect(useAppStore.getState().confirmDelete).toBe(true);
  });

  it("can set and clear pendingDeletePrompt", () => {
    const mockFile: FileEntry = {
      name: "test.txt",
      path: "/mock/test.txt",
      isDir: false,
      isSymlink: false,
      isHidden: false,
      isReadonly: false,
      size: 1024,
      modifiedMs: Date.now(),
      createdMs: Date.now(),
      extension: "txt",
      kind: "file",
    };

    useAppStore.getState().setPendingDeletePrompt({
      jobType: "trash",
      items: [mockFile],
    });

    const activePrompt = useAppStore.getState().pendingDeletePrompt;
    expect(activePrompt).not.toBeNull();
    expect(activePrompt?.jobType).toBe("trash");
    expect(activePrompt?.items.length).toBe(1);
    expect(activePrompt?.items[0].name).toBe("test.txt");

    useAppStore.getState().setPendingDeletePrompt(null);
    expect(useAppStore.getState().pendingDeletePrompt).toBeNull();
  });

  it("exports and imports confirmDelete properly in config JSON", () => {
    useAppStore.getState().setConfirmDelete(false);
    const jsonStr = useAppStore.getState().exportConfigJson();
    const parsed = JSON.parse(jsonStr);

    expect(parsed.settings.confirmDelete).toBe(false);

    useAppStore.getState().resetAllSettings();
    expect(useAppStore.getState().confirmDelete).toBe(true);

    useAppStore.getState().importConfigJson(jsonStr);
    expect(useAppStore.getState().confirmDelete).toBe(false);
  });

  it("can explicitly save settings to file and return target path", async () => {
    useAppStore.getState().setConflictStrategy("overwrite");
    const path = await saveSettingsToFile("custom/settings.json");
    expect(path).toBe("custom/settings.json");
  });

  it("enables and disables config auto-save state", () => {
    expect(isConfigAutoSaveEnabled()).toBe(false);
    enableConfigAutoSave();
    expect(isConfigAutoSaveEnabled()).toBe(true);
    disableConfigAutoSave();
    expect(isConfigAutoSaveEnabled()).toBe(false);
  });

  it("triggers auto-save debounce and flush when settings change", async () => {
    enableConfigAutoSave();

    // 修改字型設定
    useAppStore.getState().updateFontSettings({ uiFontSizePx: 18 });
    const saved = await flushAutoSave();
    expect(saved).toBeDefined();

    const json = useAppStore.getState().exportConfigJson();
    const parsed = JSON.parse(json);
    expect(parsed.settings.fontSettings.uiFontSizePx).toBe(18);
  });

  it("manages preview panel width and plugins config properly", () => {
    const store = useAppStore.getState();
    expect(store.previewPanelWidth).toBe(360);

    // 測試寬度夾緊 (260 ~ 800)
    store.setPreviewPanelWidth(200);
    expect(useAppStore.getState().previewPanelWidth).toBe(260);

    store.setPreviewPanelWidth(900);
    expect(useAppStore.getState().previewPanelWidth).toBe(800);

    store.setPreviewPanelWidth(450);
    expect(useAppStore.getState().previewPanelWidth).toBe(450);

    // 測試插件開關與匯出/匯入
    store.setPluginEnabled("builtin.image", false);
    expect(useAppStore.getState().pluginsConfig["builtin.image"]).toBe(false);

    const exported = useAppStore.getState().exportConfigJson();
    const parsed = JSON.parse(exported);
    expect(parsed.settings.previewPanelWidth).toBe(450);
    expect(parsed.settings.pluginsConfig["builtin.image"]).toBe(false);

    // 測試預設 5MB 預覽大小上限與修改
    expect(store.maxPreviewSizeBytes).toBe(5 * 1024 * 1024);
    store.setMaxPreviewSizeBytes(10 * 1024 * 1024);
    expect(useAppStore.getState().maxPreviewSizeBytes).toBe(10 * 1024 * 1024);

    // 匯入新設定
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        settings: {
          previewPanelWidth: 520,
          maxPreviewSizeBytes: 20 * 1024 * 1024,
          pluginsConfig: { "builtin.media": false },
        },
      })
    );
    expect(useAppStore.getState().previewPanelWidth).toBe(520);
    expect(useAppStore.getState().maxPreviewSizeBytes).toBe(20 * 1024 * 1024);
    expect(useAppStore.getState().pluginsConfig["builtin.media"]).toBe(false);

    // 測試 schemaVersion: 1 舊版內建外掛 ID 遷移至 builtin.*，且匯出使用 schemaVersion: 2
    expect(parsed.schemaVersion).toBe(2);
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          pluginsConfig: {
            "rfm.preview.pdf": false,
            "rfm.preview.archive-images": false,
            "rfm.preview.office": true,
          },
        },
      })
    );
    expect(useAppStore.getState().pluginsConfig["builtin.pdf"]).toBe(false);
    expect(useAppStore.getState().pluginsConfig["builtin.archive"]).toBe(false);
    expect(useAppStore.getState().pluginsConfig["rfm.preview.pdf"]).toBeUndefined();
    expect(useAppStore.getState().pluginsConfig["rfm.preview.archive-images"]).toBeUndefined();
    expect(useAppStore.getState().pluginsConfig["rfm.preview.office"]).toBe(true);

    // schemaVersion >= 2 不應重複遷移舊 key
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        schemaVersion: 2,
        settings: {
          pluginsConfig: {
            "rfm.preview.pdf": false,
            "builtin.pdf": true,
          },
        },
      })
    );
    expect(useAppStore.getState().pluginsConfig["builtin.pdf"]).toBe(true);
    expect(useAppStore.getState().pluginsConfig["rfm.preview.pdf"]).toBe(false);
  });

  it("caps tab history at 50 during continuous navigation", () => {
    const store = useAppStore.getState();
    const activeTab = store.panes.left.tabs[0];
    expect(activeTab).toBeDefined();

    // 進行 60 次導航
    for (let i = 1; i <= 60; i++) {
      useAppStore.getState().navigateTab("left", `/dir/path_${i}`);
    }

    const updatedTab = useAppStore.getState().panes.left.tabs[0];
    expect(updatedTab.history.length).toBe(50);
    expect(updatedTab.history[updatedTab.history.length - 1]).toBe("/dir/path_60");
    expect(updatedTab.historyIndex).toBe(49);
    // 第一筆應該是第 11 個路徑 (60 - 50 + 1)
    expect(updatedTab.history[0]).toBe("/dir/path_11");
  });

  it("clears specific tab history and all tabs history properly", () => {
    // 導航數次
    useAppStore.getState().navigateTab("left", "/dir/a");
    useAppStore.getState().navigateTab("left", "/dir/b");
    useAppStore.getState().navigateTab("left", "/dir/c");

    let leftTab = useAppStore.getState().panes.left.tabs[0];
    expect(leftTab.history.length).toBeGreaterThan(1);

    // 清除單一分頁
    useAppStore.getState().clearTabHistory("left", leftTab.id);
    leftTab = useAppStore.getState().panes.left.tabs[0];
    expect(leftTab.history).toEqual(["/dir/c"]);
    expect(leftTab.historyIndex).toBe(0);

    // 再次導航
    useAppStore.getState().navigateTab("left", "/dir/d");
    expect(useAppStore.getState().panes.left.tabs[0].history.length).toBe(2);

    // 清除所有分頁
    useAppStore.getState().clearAllTabHistory();
    leftTab = useAppStore.getState().panes.left.tabs[0];
    expect(leftTab.history).toEqual(["/dir/d"]);
    expect(leftTab.historyIndex).toBe(0);
  });

  it("sanitizes excessive history when importing config", () => {
    const hugeHistory = Array.from({ length: 120 }, (_, i) => `/legacy/path_${i}`);
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        settings: {
          panes: {
            left: {
              activeTabId: "tab_1",
              tabs: [
                {
                  id: "tab_1",
                  title: "Legacy",
                  path: "/legacy/path_119",
                  history: hugeHistory,
                  historyIndex: 119,
                },
              ],
            },
            right: {
              activeTabId: "tab_2",
              tabs: [
                {
                  id: "tab_2",
                  title: "Legacy 2",
                  path: "/root",
                  history: ["/root"],
                  historyIndex: 0,
                },
              ],
            },
          },
        },
      })
    );

    const importedTab = useAppStore.getState().panes.left.tabs[0];
    expect(importedTab.history.length).toBe(50);
    expect(importedTab.history[49]).toBe("/legacy/path_119");
    expect(importedTab.historyIndex).toBe(49);
  });

  it("resets state completely to pure factory defaults including tabs and clear localStorage", () => {
    // 模擬操作產生多個歷史與非預設設定
    useAppStore.getState().navigateTab("left", "/dir/custom1");
    useAppStore.getState().navigateTab("left", "/dir/custom2");
    useAppStore.getState().openArchiveInspector("/dir/custom2/test.zip");
    useAppStore.getState().setShowHiddenFiles(true);
    expect(useAppStore.getState().panes.left.tabs[0].history.length).toBe(3);
    expect(useAppStore.getState().archiveInspector).not.toBeNull();

    // 執行徹底出廠重置
    useAppStore.getState().resetToFactoryDefaults("/factory/home");

    const state = useAppStore.getState();
    expect(state.archiveInspector).toBeNull();
    expect(state.showHiddenFiles).toBe(false);
    expect(state.panes.left.tabs.length).toBe(1);
    expect(state.panes.left.tabs[0].path).toBe("/factory/home");
    expect(state.panes.left.tabs[0].history).toEqual(["/factory/home"]);
    expect(state.panes.left.tabs[0].historyIndex).toBe(0);
    expect(state.panes.right.tabs[0].history).toEqual(["/factory/home"]);
  });

  it("falls back to pure factory default panes when imported config lacks panes", () => {
    // 模擬已存在的髒歷史
    useAppStore.getState().navigateTab("left", "/dirty/path1");
    useAppStore.getState().navigateTab("left", "/dirty/path2");

    // 匯入完全缺少 panes 欄位的極簡設定檔（如 Rust 後端預設或手動 JSON）
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        settings: {
          confirmDelete: false,
          conflictStrategy: "skip",
        },
      })
    );

    const state = useAppStore.getState();
    expect(state.confirmDelete).toBe(false);
    expect(state.conflictStrategy).toBe("skip");
    // 驗證 panes 自動重置為出廠乾淨狀態，絕不保留髒歷史
    expect(state.panes.left.tabs[0].history.length).toBe(1);
    expect(state.panes.left.tabs[0].historyIndex).toBe(0);
  });

  it("manages bookmarks properly and preserves all paths including devops_workspace", () => {
    const store = useAppStore.getState();
    expect(store.bookmarks).toEqual([]);

    // 新增書籤 (含反斜線自動正規化)
    store.addBookmark("Tools", "D:\\tools");
    store.addBookmark("DevOps", "D:/devops_workspace");
    store.addBookmark("Private", "D:\\devops_workspace\\private");

    let bookmarks = useAppStore.getState().bookmarks;
    expect(bookmarks.length).toBe(3);
    expect(bookmarks[0]).toEqual({ label: "Tools", path: "D:/tools" });
    expect(bookmarks[1]).toEqual({ label: "DevOps", path: "D:/devops_workspace" });
    expect(bookmarks[2]).toEqual({ label: "Private", path: "D:/devops_workspace/private" });

    // 重複新增應略過
    store.addBookmark("Duplicate", "D:\\tools");
    expect(useAppStore.getState().bookmarks.length).toBe(3);

    // 匯出設定驗證
    const exportedJson = useAppStore.getState().exportConfigJson();
    const parsed = JSON.parse(exportedJson);
    expect(parsed.settings.bookmarks.length).toBe(3);

    // 重設狀態後重新匯入
    useAppStore.getState().resetToFactoryDefaults();
    expect(useAppStore.getState().bookmarks).toEqual([]);

    useAppStore.getState().importConfigJson(exportedJson);
    bookmarks = useAppStore.getState().bookmarks;
    expect(bookmarks.length).toBe(3);
    expect(bookmarks.some((b) => b.path === "D:/devops_workspace")).toBe(true);
    expect(bookmarks.some((b) => b.path === "D:/devops_workspace/private")).toBe(true);
    expect(bookmarks.some((b) => b.path === "D:/tools")).toBe(true);

    // 移除書籤 (支援反斜線與正斜線移除)
    useAppStore.getState().removeBookmark("D:\\devops_workspace\\private");
    expect(useAppStore.getState().bookmarks.length).toBe(2);
    expect(useAppStore.getState().bookmarks.some((b) => b.path === "D:/devops_workspace/private")).toBe(false);

    // 匯入包含髒資料的書籤陣列防禦測試
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        settings: {
          bookmarks: [
            { label: "Valid", path: "E:/data" },
            null,
            { label: 123, path: "invalid" },
            { path: "missing_label" },
            "just_a_string",
          ],
        },
      })
    );
    expect(useAppStore.getState().bookmarks).toEqual([{ label: "Valid", path: "E:/data" }]);
  });

  it("supports sorting bookmarks A-Z and manual drag-reordering with persistence round-trip", () => {
    useAppStore.getState().addBookmarks([
      { label: "Zebra", path: "D:/zebra" },
      { label: "alpha", path: "D:/alpha" },
      { label: "Middle", path: "D:/middle" },
    ]);

    // 1. Sort A-Z
    useAppStore.getState().sortBookmarksAlphabetically();
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "alpha",
      "Middle",
      "Zebra",
    ]);

    // 2. Manual reorder (move Zebra to top)
    useAppStore.getState().reorderBookmarks("D:/zebra", "D:/alpha");
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Zebra",
      "alpha",
      "Middle",
    ]);

    // 3. Round-trip persistence preserves exact custom order
    const exported = useAppStore.getState().exportConfigJson();
    useAppStore.getState().resetToFactoryDefaults();
    expect(useAppStore.getState().bookmarks).toEqual([]);
    useAppStore.getState().importConfigJson(exported);
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Zebra",
      "alpha",
      "Middle",
    ]);
  });

  it("supports bookmark groups lifecycle, inline rename, per-group sort, zero-data-loss group deletion, and backward-compatible config round-trip", () => {
    useAppStore.getState().addBookmarks([
      { label: "Z-Proj", path: "D:/zproj" },
      { label: "A-Proj", path: "D:/aproj" },
      { label: "Notes", path: "D:/notes" },
    ]);

    const workId = useAppStore.getState().addBookmarkGroup("Work");
    const mediaId = useAppStore.getState().addBookmarkGroup("Media");
    expect(useAppStore.getState().bookmarkGroups.map((g) => g.name)).toEqual([
      "Work",
      "Media",
    ]);

    // Move bookmarks into Work group and rename one
    useAppStore.getState().moveBookmarkToGroup("D:/zproj", workId);
    useAppStore.getState().moveBookmarkToGroup("D:/aproj", workId);
    useAppStore.getState().renameBookmark("D:/notes", "My Notes");
    expect(
      useAppStore.getState().bookmarks.find((b) => b.path === "D:/notes")?.label
    ).toBe("My Notes");

    // Rename & reorder & collapse group
    useAppStore.getState().renameBookmarkGroup(workId, "Projects");
    useAppStore.getState().toggleBookmarkGroupCollapsed(workId);
    useAppStore.getState().reorderBookmarkGroups(mediaId, workId);
    expect(useAppStore.getState().bookmarkGroups).toEqual([
      { id: mediaId, name: "Media", collapsed: false },
      { id: workId, name: "Projects", collapsed: true },
    ]);

    // Sort only Work group A-Z
    useAppStore.getState().sortBookmarkGroupAlphabetically(workId);
    expect(
      useAppStore
        .getState()
        .bookmarks.filter((b) => b.groupId === workId)
        .map((b) => b.label)
    ).toEqual(["A-Proj", "Z-Proj"]);

    // Export -> reset -> import round-trip preserves groups and groupId
    const exported = useAppStore.getState().exportConfigJson();
    useAppStore.getState().resetToFactoryDefaults();
    expect(useAppStore.getState().bookmarkGroups).toEqual([]);
    expect(useAppStore.getState().bookmarks).toEqual([]);

    useAppStore.getState().importConfigJson(exported);
    expect(useAppStore.getState().bookmarkGroups).toEqual([
      { id: mediaId, name: "Media", collapsed: false },
      { id: workId, name: "Projects", collapsed: true },
    ]);
    expect(
      useAppStore
        .getState()
        .bookmarks.filter((b) => b.groupId === workId)
        .map((b) => b.label)
    ).toEqual(["A-Proj", "Z-Proj"]);

    // Deleting a non-empty group ungroups its bookmarks (zero data loss)
    useAppStore.getState().deleteBookmarkGroup(workId);
    expect(useAppStore.getState().bookmarkGroups.map((g) => g.id)).toEqual([
      mediaId,
    ]);
    expect(useAppStore.getState().bookmarks.length).toBe(3);
    expect(
      useAppStore.getState().bookmarks.every((b) => b.groupId === undefined)
    ).toBe(true);

    // Backward compatibility: importing legacy config without bookmarkGroups sanitizes orphaned groupId
    useAppStore.getState().importConfigJson(
      JSON.stringify({
        settings: {
          bookmarks: [{ label: "Legacy", path: "E:/legacy", groupId: "ghost" }],
        },
      })
    );
    expect(useAppStore.getState().bookmarkGroups).toEqual([]);
    expect(useAppStore.getState().bookmarks).toEqual([
      { label: "Legacy", path: "E:/legacy" },
    ]);
  });

  describe("Locked Tab Navigation & Path Deduplication", () => {
    it("normalizes tab paths correctly with normalizeTabPath", () => {
      expect(normalizeTabPath("d:\\projects\\repo\\")).toBe("D:/projects/repo");
      expect(normalizeTabPath("c:\\")).toBe("C:/");
      expect(normalizeTabPath("C:")).toBe("C:/");
      expect(normalizeTabPath("/var/log/")).toBe("/var/log");
      expect(normalizeTabPath("/")).toBe("/");
      expect(normalizeTabPath("~")).toBe("~");
    });

    it("prevents locked tab path from being modified and auto opens a new tab on navigation", () => {
      // 準備初始分頁並鎖定
      useAppStore.getState().initDefaultPaths("D:/locked_root");
      const initialTabId = useAppStore.getState().panes.left.activeTabId;
      useAppStore.getState().setTabColor("left", initialTabId, "#3b82f6");
      useAppStore.getState().toggleTabLock("left", initialTabId);

      const lockedTab = useAppStore.getState().panes.left.tabs[0];
      expect(lockedTab.locked).toBe(true);
      expect(lockedTab.path).toBe("D:/locked_root");

      // 導航至不同路徑
      useAppStore.getState().navigateTab("left", "D:/locked_root/child");

      const paneState = useAppStore.getState().panes.left;
      // 原鎖定分頁路徑依然固定不動！
      const origTab = paneState.tabs.find((t) => t.id === initialTabId);
      expect(origTab?.path).toBe("D:/locked_root");
      expect(origTab?.locked).toBe(true);

      // 自動建立了新分頁，且成為作用中分頁，並繼承父分頁顏色
      expect(paneState.tabs.length).toBe(2);
      const newActiveTab = paneState.tabs.find((t) => t.id === paneState.activeTabId);
      expect(newActiveTab?.id).not.toBe(initialTabId);
      expect(newActiveTab?.path).toBe("D:/locked_root/child");
      expect(newActiveTab?.locked).toBe(false);
      expect(newActiveTab?.color).toBe("#3b82f6");
      // 新分頁應緊鄰插入於鎖定分頁後方 (index 1)
      expect(paneState.tabs[1].id).toBe(newActiveTab?.id);
    });

    it("deduplicates tabs: switches to existing tab instead of creating duplicate when path already exists", () => {
      useAppStore.getState().initDefaultPaths("D:/root");
      const lockedTabId = useAppStore.getState().panes.left.activeTabId;
      useAppStore.getState().toggleTabLock("left", lockedTabId);

      // 第一次從鎖定分頁導航至 /sub1 -> 自動開新分頁
      useAppStore.getState().navigateTab("left", "D:/sub1");
      expect(useAppStore.getState().panes.left.tabs.length).toBe(2);
      const sub1TabId = useAppStore.getState().panes.left.activeTabId;
      expect(sub1TabId).not.toBe(lockedTabId);

      // 切換回鎖定分頁
      useAppStore.getState().setActiveTab("left", lockedTabId);
      expect(useAppStore.getState().panes.left.activeTabId).toBe(lockedTabId);

      // 第二次在鎖定分頁再次點擊 /sub1 (大小寫/反斜線等價)
      useAppStore.getState().navigateTab("left", "d:\\sub1\\");

      // 應直接切換至既有分頁 sub1TabId，不得增加重複分頁！
      expect(useAppStore.getState().panes.left.tabs.length).toBe(2);
      expect(useAppStore.getState().panes.left.activeTabId).toBe(sub1TabId);
    });

    it("stays on locked tab when navigating to its own path", () => {
      useAppStore.getState().initDefaultPaths("D:/home");
      const lockedTabId = useAppStore.getState().panes.left.activeTabId;
      useAppStore.getState().toggleTabLock("left", lockedTabId);

      // 在鎖定分頁重複導航至自身路徑
      useAppStore.getState().navigateTab("left", "d:/home/");
      expect(useAppStore.getState().panes.left.tabs.length).toBe(1);
      expect(useAppStore.getState().panes.left.activeTabId).toBe(lockedTabId);
    });

    it("prevents goBack and goForward on locked tabs", () => {
      // 先在未鎖定時導航產生歷史
      useAppStore.getState().initDefaultPaths("D:/step1");
      useAppStore.getState().navigateTab("left", "D:/step2");
      const tabId = useAppStore.getState().panes.left.activeTabId;
      expect(useAppStore.getState().panes.left.tabs[0].historyIndex).toBe(1);

      // 鎖定此分頁
      useAppStore.getState().toggleTabLock("left", tabId);

      // 嘗試上一頁與下一頁
      useAppStore.getState().goBack("left");
      expect(useAppStore.getState().panes.left.tabs[0].path).toBe("D:/step2");
      expect(useAppStore.getState().panes.left.tabs[0].historyIndex).toBe(1);

      useAppStore.getState().goForward("left");
      expect(useAppStore.getState().panes.left.tabs[0].path).toBe("D:/step2");
      expect(useAppStore.getState().panes.left.tabs[0].historyIndex).toBe(1);
    });

    it("deduplicates when addTab is called with an existing path, unless forceNew is specified", () => {
      useAppStore.getState().initDefaultPaths("D:/initial");
      const firstTabId = useAppStore.getState().panes.left.activeTabId;

      // 呼叫 addTab 傳入既有路徑 -> 切換至該分頁
      useAppStore.getState().addTab("left", "D:/initial");
      expect(useAppStore.getState().panes.left.tabs.length).toBe(1);
      expect(useAppStore.getState().panes.left.activeTabId).toBe(firstTabId);

      // 呼叫 addTab 傳入新路徑 -> 開立新分頁
      useAppStore.getState().addTab("left", "D:/new_path");
      expect(useAppStore.getState().panes.left.tabs.length).toBe(2);

      // 呼叫 addTab forceNew=true -> 強制開立新分頁
      useAppStore.getState().addTab("left", "D:/new_path", "none", true);
      expect(useAppStore.getState().panes.left.tabs.length).toBe(3);
    });

    it("switches to existing tab when an unlocked tab navigates to an already-open path", () => {
      useAppStore.getState().initDefaultPaths("D:/tab1");
      const tab1Id = useAppStore.getState().panes.left.activeTabId;

      // 建立第二個分頁
      useAppStore.getState().addTab("left", "D:/tab2", "none", true);
      expect(useAppStore.getState().panes.left.tabs.length).toBe(2);
      expect(useAppStore.getState().panes.left.activeTabId).not.toBe(tab1Id);

      // 在 tab2 中導航至 tab1 的路徑 -> 智慧切換回 tab1，避免分頁路徑重複
      useAppStore.getState().navigateTab("left", "D:/tab1");
      expect(useAppStore.getState().panes.left.activeTabId).toBe(tab1Id);
    });
  });

  describe("parent navigation cursor memory and batch bookmarks", () => {
    it("computes direct child path correctly using findDirectChildPath", () => {
      expect(findDirectChildPath("D:/projects", "D:/projects/repo/src")).toBe(
        "D:/projects/repo"
      );
      expect(findDirectChildPath("D:/projects", "D:/projects/repo")).toBe(
        "D:/projects/repo"
      );
      expect(findDirectChildPath("D:/", "D:/projects/repo")).toBe("D:/projects");
      expect(findDirectChildPath("/home/user", "/home/user/docs/report.pdf")).toBe(
        "/home/user/docs"
      );
      // Not a descendant or same path
      expect(findDirectChildPath("D:/projects", "D:/projects")).toBeNull();
      expect(findDirectChildPath("D:/projects", "C:/other/path")).toBeNull();
      expect(findDirectChildPath("D:/projects/a", "D:/projects/b")).toBeNull();
    });

    it("sets pendingFocusPath when navigating to a parent directory via navigateTab", () => {
      useAppStore.getState().initDefaultPaths("D:/parent/child_folder");
      useAppStore.getState().navigateTab("left", "D:/parent");
      const activeTab = useAppStore
        .getState()
        .panes.left.tabs.find(
          (t) => t.id === useAppStore.getState().panes.left.activeTabId
        );
      expect(activeTab?.path).toBe("D:/parent");
      expect(activeTab?.pendingFocusPath).toBe("D:/parent/child_folder");

      // clearPendingFocus resets it
      useAppStore.getState().clearPendingFocus("left", activeTab!.id);
      const updatedTab = useAppStore
        .getState()
        .panes.left.tabs.find((t) => t.id === activeTab!.id);
      expect(updatedTab?.pendingFocusPath).toBeNull();
    });

    it("sets pendingFocusPath when navigating back via goBack and clears filterQuery", () => {
      useAppStore.getState().initDefaultPaths("D:/parent");
      useAppStore.getState().navigateTab("left", "D:/parent/sub_dir");
      useAppStore.getState().setTabFilterQuery("left", "abc");
      expect(useAppStore.getState().panes.left.tabs[0].path).toBe(
        "D:/parent/sub_dir"
      );

      useAppStore.getState().goBack("left");
      const activeTab = useAppStore.getState().panes.left.tabs[0];
      expect(activeTab.path).toBe("D:/parent");
      expect(activeTab.pendingFocusPath).toBe("D:/parent/sub_dir");
      expect(activeTab.filterQuery).toBe("");

      useAppStore.getState().setTabFilterQuery("left", "xyz");
      useAppStore.getState().goForward("left");
      const forwardTab = useAppStore.getState().panes.left.tabs[0];
      expect(forwardTab.path).toBe("D:/parent/sub_dir");
      expect(forwardTab.filterQuery).toBe("");
    });

    it("supports batch adding bookmarks with addBookmarks and deduplicates", () => {
      useAppStore.getState().addBookmark("Existing", "D:/existing");
      expect(useAppStore.getState().bookmarks.length).toBe(1);

      const added = useAppStore.getState().addBookmarks([
        { label: "Existing Duplicate", path: "d:/existing/" }, // duplicate, should be skipped
        { label: "Folder 1", path: "D:/folder1" },
        { label: "Folder 2", path: "D:/folder2" },
      ]);

      expect(added).toBe(2);
      const currentBookmarks = useAppStore.getState().bookmarks;
      expect(currentBookmarks.length).toBe(3);
      expect(currentBookmarks.map((b) => b.path)).toEqual([
        "D:/existing",
        "D:/folder1",
        "D:/folder2",
      ]);
    });
  });

  describe("Single-Pane & Archive Inspector Lifecycle", () => {
    it("opens, navigates, selects, and closes archiveInspector without touching main pane", () => {
      useAppStore.getState().initDefaultPaths("D:/comics");

      useAppStore.getState().openArchiveInspector("D:/comics/vol1.cbz");
      let state = useAppStore.getState();
      expect(state.archiveInspector).toEqual({
        archivePath: "D:/comics/vol1.cbz",
        currentPath: "D:/comics/vol1.cbz::",
        selectedEntryPath: null,
      });
      expect(state.panes.left.tabs[0].path).toBe("D:/comics");

      useAppStore
        .getState()
        .navigateArchiveInspector("D:/comics/vol1.cbz::ch01");
      state = useAppStore.getState();
      expect(state.archiveInspector?.currentPath).toBe(
        "D:/comics/vol1.cbz::ch01"
      );
      expect(state.archiveInspector?.selectedEntryPath).toBeNull();

      useAppStore
        .getState()
        .selectArchiveEntry("D:/comics/vol1.cbz::ch01/001.jpg");
      expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
        "D:/comics/vol1.cbz::ch01/001.jpg"
      );

      // Closing records dismissal so auto-open for the same archive does not re-pop it
      useAppStore.getState().closeArchiveInspector();
      expect(useAppStore.getState().archiveInspector).toBeNull();

      useAppStore
        .getState()
        .openArchiveInspector("D:/comics/vol1.cbz", { auto: true });
      expect(useAppStore.getState().archiveInspector).toBeNull();

      // Explicit open (e.g., Enter / double-click) or selecting a different archive opens normally
      useAppStore.getState().openArchiveInspector("D:/comics/vol1.cbz");
      expect(useAppStore.getState().archiveInspector?.archivePath).toBe(
        "D:/comics/vol1.cbz"
      );

      useAppStore.getState().closeArchiveInspector();
      useAppStore
        .getState()
        .openArchiveInspector("D:/comics/vol2.cbz", { auto: true });
      expect(useAppStore.getState().archiveInspector?.archivePath).toBe(
        "D:/comics/vol2.cbz"
      );
    });

    it("automatically closes archiveInspector when main pane navigates to another directory", () => {
      useAppStore.getState().initDefaultPaths("D:/comics");
      useAppStore.getState().openArchiveInspector("D:/comics/vol1.cbz");
      expect(useAppStore.getState().archiveInspector).not.toBeNull();

      useAppStore.getState().navigateTab("left", "D:/documents");
      expect(useAppStore.getState().archiveInspector).toBeNull();
      expect(useAppStore.getState().panes.left.tabs[0].path).toBe(
        "D:/documents"
      );
    });

    it("safely imports legacy settings containing dualPaneEnabled and right pane", () => {
      useAppStore.getState().importConfigJson(
        JSON.stringify({
          settings: {
            dualPaneEnabled: true,
            showHiddenFiles: true,
            panes: {
              left: {
                activeTabId: "tab_l",
                tabs: [
                  {
                    id: "tab_l",
                    title: "Main",
                    path: "D:/main",
                    history: ["D:/main"],
                    historyIndex: 0,
                  },
                ],
              },
              right: {
                activeTabId: "tab_r",
                tabs: [
                  {
                    id: "tab_r",
                    title: "LegacyRight",
                    path: "D:/legacy_right",
                    history: ["D:/legacy_right"],
                    historyIndex: 0,
                  },
                ],
              },
            },
          },
        })
      );

      const state = useAppStore.getState();
      expect(state.showHiddenFiles).toBe(true);
      expect(state.panes.left.tabs[0].path).toBe("D:/main");
      expect(state.activePane).toBe("left");
    });
  });

  describe("Theme Persistence & Defaults", () => {
    it("defaults to dark theme, switches to light, persists in export/import, and resets cleanly", () => {
      expect(useAppStore.getState().theme).toBe("dark");

      useAppStore.getState().setTheme("light");
      expect(useAppStore.getState().theme).toBe("light");

      const exported = useAppStore.getState().exportConfigJson();
      const parsed = JSON.parse(exported);
      expect(parsed.settings.theme).toBe("light");

      useAppStore.getState().resetToFactoryDefaults();
      expect(useAppStore.getState().theme).toBe("dark");

      useAppStore.getState().importConfigJson(exported);
      expect(useAppStore.getState().theme).toBe("light");

      // Invalid theme values fall back to existing state
      useAppStore.getState().importConfigJson(
        JSON.stringify({ settings: { theme: "neon" } })
      );
      expect(useAppStore.getState().theme).toBe("light");

      useAppStore.getState().resetAllSettings();
      expect(useAppStore.getState().theme).toBe("dark");
    });

    it("persists system theme, colorPreset, and accentColor (preset + custom hex) with fallback safety", () => {
      const store = useAppStore.getState();
      expect(store.colorPreset).toBe("slate");
      expect(store.accentColor).toBe("blue");

      store.setTheme("system");
      store.setColorPreset("catppuccin");
      store.setAccentColor("#ff6600");

      const exported = useAppStore.getState().exportConfigJson();
      const parsed = JSON.parse(exported);
      expect(parsed.settings.theme).toBe("system");
      expect(parsed.settings.colorPreset).toBe("catppuccin");
      expect(parsed.settings.accentColor).toBe("#ff6600");

      useAppStore.getState().resetColorStyle();
      expect(useAppStore.getState().theme).toBe("dark");
      expect(useAppStore.getState().colorPreset).toBe("slate");
      expect(useAppStore.getState().accentColor).toBe("blue");

      useAppStore.getState().importConfigJson(exported);
      expect(useAppStore.getState().theme).toBe("system");
      expect(useAppStore.getState().colorPreset).toBe("catppuccin");
      expect(useAppStore.getState().accentColor).toBe("#ff6600");

      // Legacy or malformed fields fall back without breaking valid values
      useAppStore.getState().importConfigJson(
        JSON.stringify({
          settings: {
            theme: "invalid",
            colorPreset: "nonexistent",
            accentColor: "#zzz",
          },
        })
      );
      expect(useAppStore.getState().theme).toBe("system");
      expect(useAppStore.getState().colorPreset).toBe("catppuccin");
      expect(useAppStore.getState().accentColor).toBe("#ff6600");

      useAppStore.getState().resetToFactoryDefaults();
      expect(useAppStore.getState().colorPreset).toBe("slate");
      expect(useAppStore.getState().accentColor).toBe("blue");
    });

    it("manages and persists sidebar visibility, width, block order, collapse, and height", () => {
      const store = useAppStore.getState();
      expect(store.showSidebar).toBe(true);
      expect(store.sidebarWidth).toBe(224);
      expect(store.sidebarBlocks.map((b) => b.id)).toEqual([
        "quickAccess",
        "bookmarks",
        "drives",
      ]);

      store.setShowSidebar(false);
      store.setSidebarWidth(100);
      expect(useAppStore.getState().sidebarWidth).toBe(160);
      store.setSidebarWidth(999);
      expect(useAppStore.getState().sidebarWidth).toBe(420);
      store.setSidebarWidth(280);

      store.toggleSidebarBlockVisible("quickAccess");
      store.toggleSidebarBlockCollapsed("bookmarks");
      store.moveSidebarBlock("drives", "up");
      store.setSidebarBlockHeight("drives", 200);

      const exported = useAppStore.getState().exportConfigJson();
      const parsed = JSON.parse(exported);
      expect(parsed.settings.showSidebar).toBe(false);
      expect(parsed.settings.sidebarWidth).toBe(280);
      expect(parsed.settings.sidebarBlocks).toEqual([
        { id: "quickAccess", visible: false, collapsed: false, heightPx: null },
        { id: "drives", visible: true, collapsed: false, heightPx: 200 },
        { id: "bookmarks", visible: true, collapsed: true, heightPx: null },
      ]);

      useAppStore.getState().resetSidebarLayout();
      expect(useAppStore.getState().showSidebar).toBe(true);
      expect(useAppStore.getState().sidebarWidth).toBe(224);
      expect(useAppStore.getState().sidebarBlocks.map((b) => b.id)).toEqual([
        "quickAccess",
        "bookmarks",
        "drives",
      ]);

      useAppStore.getState().importConfigJson(exported);
      expect(useAppStore.getState().showSidebar).toBe(false);
      expect(useAppStore.getState().sidebarWidth).toBe(280);
      expect(useAppStore.getState().sidebarBlocks[1]).toEqual({
        id: "drives",
        visible: true,
        collapsed: false,
        heightPx: 200,
      });

      // Legacy config without sidebar fields preserves current valid state
      useAppStore.getState().resetToFactoryDefaults();
      useAppStore.getState().importConfigJson(
        JSON.stringify({ settings: { showHiddenFiles: true } })
      );
      expect(useAppStore.getState().showSidebar).toBe(true);
      expect(useAppStore.getState().sidebarWidth).toBe(224);
      expect(useAppStore.getState().sidebarBlocks.length).toBe(3);
    });

    it("persists and sanitizes detailsColumnOrder in config JSON", () => {
      const store = useAppStore.getState();
      expect(store.detailsColumnOrder).toEqual([
        "name",
        "size",
        "extension",
        "modifiedMs",
      ]);

      store.reorderDetailsColumns("modifiedMs", "size");
      expect(useAppStore.getState().detailsColumnOrder).toEqual([
        "name",
        "modifiedMs",
        "size",
        "extension",
      ]);

      const exported = useAppStore.getState().exportConfigJson();
      useAppStore.getState().resetDetailsColumnOrder();
      expect(useAppStore.getState().detailsColumnOrder).toEqual([
        "name",
        "size",
        "extension",
        "modifiedMs",
      ]);

      useAppStore.getState().importConfigJson(exported);
      expect(useAppStore.getState().detailsColumnOrder).toEqual([
        "name",
        "modifiedMs",
        "size",
        "extension",
      ]);
    });
  });
});
