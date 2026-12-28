> 🌐 [English](CHANGELOG.md) | **繁體中文**

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.23.0] - 2026-12-28

### Changed
- **上方磁碟列預設點擊開新分頁（遵守分頁不重複原則）** (`src/components/DriveBar.tsx`, `src/i18n/`):
  - 點擊上方**磁碟列（Drive Bar）**任一磁碟按鈕時，預設改為於新分頁開啟（呼叫 `addTab`）；若該磁碟根目錄分頁已存在，則自動切換至既有分頁，不產生重複分頁。

### Fixed
- **修復分頁拖曳排序在 Windows WebView2 無效問題並即時持久化** (`src/components/TabBar.tsx`, `src/store/useAppStore.ts`, `src/components/TabBar.integration.test.tsx`):
  - 將原本受限於 Tauri 2 WebView2 `dragDropEnabled: true` 攔截的 HTML5 `draggable` 分頁拖曳，改為原生滑鼠事件水平拖曳排序（附即時左右插入線指示、防誤觸點擊切換、完整保留拖放檔案至分頁功能），並於 `reorderTabs` 補上 `settings.json` 自動存檔。

## [0.22.0] - 2026-12-25

### Changed
- **上方獨立磁碟列（Drive Bar）與統一書籤側邊欄** (`src/components/DriveBar.tsx`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/store/useAppStore.ts`, `src/i18n/`):
  - 將**磁碟代號與裝置**由左側邊欄移至分頁列正上方的精簡橫向**磁碟列（Drive Bar）**，以膠囊按鈕呈現各磁碟剩餘空間、`2px` 底部容量條與目前磁碟高亮，支援 `Ctrl/Cmd+點擊` 與滑鼠中鍵開新分頁、拖放檔案至磁碟傳檔、一鍵刷新，以及頂部工具列**磁碟列顯示/隱藏開關**（`showDriveBar` 自動持久化至 `settings.json`）。
  - 簡化左側邊欄為專注的**統一書籤面板**，將系統動態**快速存取（Quick Access）**整合為書籤清單頂部可折疊與可隱藏的系統群組（`showQuickAccess`、`quickAccessCollapsed` 持久化並向下相容舊設定），把完整側邊欄垂直空間留給書籤與群組。

## [0.21.0] - 2026-12-25

### Added
- **書籤一鍵 A–Z 排序與拖拉調整順序** (`src/utils/bookmarks.ts`, `src/store/useAppStore.ts`, `src/components/Sidebar.tsx`, `src/types.ts`, `src/i18n/`):
  - 於側邊欄「我的書籤」標題列新增一鍵 **A–Z ↔ Z–A 切換排序** (`ArrowDownAZ` / `ArrowUpZA`) 按鈕，採用跨語系一致的英數優先自然排序（`en` 規則，確保英文字母固定排在中文之前，不因 Windows `zh-TW` 語系將中文置頂）；重複點擊即時切換 A–Z 與 Z–A，無任何區塊達 2 筆書籤時自動停用。
  - 支援以滑鼠事件垂直拖拉書籤列自由調整位置（附即時上下插入線提示與防誤觸導航保護，與拖放檔案至書籤零衝突），並自動持久化自訂順序至 `settings.json`。
- **書籤群組、右鍵專屬選單、行內改名與開新分頁導航** (`src/components/BookmarkContextMenu.tsx`, `src/components/Sidebar.tsx`, `src/utils/bookmarks.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - 新增單層可折疊**書籤群組**（顯示於未分類書籤上方，於 `settings.json` 以 `bookmarkGroups` 與選用 `bookmarks[].groupId` 向下相容持久化；刪除群組時自動將成員移回未分類，零資料遺失）。
  - 新增書籤項目右鍵選單（**開啟**、**在新分頁開啟**、**重新命名**、**移至群組／未分類／新增群組**、**複製路徑**、**在此開啟終端機**、**在系統檔案總管中顯示**、**移除書籤**）與群組標題右鍵選單（**重新命名群組**、**依名稱 A–Z 排序此群組**、**展開／折疊**、**刪除群組**）。
  - 支援書籤與群組行內改名（`Enter`／失焦儲存、`Esc` 取消）、跨群組滑鼠拖拉（含拖放至折疊群組標題與「移出群組」落點區）、群組標題垂直拖拉排序，以及 `Ctrl/Cmd+點擊` 與滑鼠中鍵於新分頁開啟書籤。

### Fixed
- **修復從外部拖曳檔案或拖曳目錄至其他磁碟時複製兩份的問題** (`src/App.tsx`, `src/dragDropDeduplication.integration.test.tsx`):
  - 修復 `getCurrentWebview().onDragDropEvent`（及 Tauri `listen` 事件）在非同步註冊尚未 resolve 前即觸發 `useEffect` cleanup（例如啟動載入 `settings.json` 切換語系／衝突策略，或 `React.StrictMode` 二次掛載）導致舊監聽器洩漏未取消，進而對單次拖放排入兩筆相同複製任務的缺陷。
  - 改用 `ref` 持有最新 `handleExternalDroppedFiles` 讓 `onDragDropEvent` 僅於掛載時註冊一次並加上 `disposed` 取消防護，同時加入 500 ms 同目標同來源去重防護作為縱深防禦。

## [0.20.0] - 2026-12-23

### Added
- **可自訂與可縮放左側邊欄（Level 1 佈局客製化）** (`src/components/Sidebar.tsx`, `src/utils/sidebarLayout.ts`, `src/store/useAppStore.ts`, `src/App.tsx`, `src/i18n/`):
  - 工具列新增側邊欄開關按鈕與可自訂快捷鍵 `Ctrl+B`（`toggle_sidebar`），可快速顯示或隱藏左側導覽邊欄。
  - 側邊欄右緣新增水平拖拉縮放把手（`160–420px`，雙擊重設為預設 `224px`）。
  - 支援對「快速存取」、「我的書籤」、「磁碟代號與裝置」三大區塊直接**拖拉標題列調換順序**、每個區塊標題列右側一鍵**關閉 (`×`)**（側邊欄頂部亦可一鍵關閉整個側邊欄）、點擊標題折疊/展開、底部拖拉調整個別區塊高度（`72–600px`，雙擊恢復自動高度）、帶隱藏數量提示的還原選單，以及全部隱藏時的空狀態一鍵還原。
  - 將 `showSidebar`、`sidebarWidth` 與 `sidebarBlocks` 納入 `settings.json` 自動持久化與匯出/匯入，內建超界夾緊、去重防呆、舊版設定向下相容與出廠重置。
- **五大檔案檢視模式（詳細資料、精簡清單、並排卡片、中圖示網格、大縮圖）** (`src/components/FilePane.tsx`, `src/utils/viewModes.ts`, `src/utils/keyboardNavigation.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - 將各分頁獨立記憶的 `ViewMode` 擴充為 5 種模式：**詳細資料（Details）**、**精簡清單（Compact List，高密度虛擬滾動列）**、**並排卡片（Tiles，橫向卡片顯示圖示、類型與大小）**、**中圖示網格（Medium Grid）**與**大縮圖（Large Thumbnails，圖片檔透過 `convertFileSrc` 懶載入顯示實際縮圖並具圖示回退）**。
  - 工具列升級為 5 模式一鍵切換列，完整支援多欄方向鍵導覽、滑鼠框選與 `settings.json` 持久化與向下相容。
- **詳細資料檢視欄位拖拉排序** (`src/components/FilePane.tsx`, `src/utils/detailsColumns.ts`, `src/store/useAppStore.ts`, `src/types.ts`, `src/i18n/`):
  - 支援直接左右拖曳「名稱」、「大小」、「類型」、「修改時間」欄位標題列自由調整欄位順序（附即時插入線提示、保留點擊排序與拖拉欄寬），並自動持久化 `detailsColumnOrder` 至 `settings.json`。

## [0.19.0] - 2026-12-21

### Added
- **檔案雜湊計算體驗重構（按需 SHA-256 / MD5、跨分頁快取、進度取消與目標比對）** (`src-tauri/src/system_ops.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/models.rs`, `src/store/useAppStore.ts`, `src/components/ChecksumSection.tsx`, `src/components/PreviewPanel.tsx`, `src/components/DetailsModal.tsx`, `src/utils/checksumUtils.ts`):
  - 移除較少使用的 CRC32，將原本一次算三種改為獨立的 **SHA-256** 與 **MD5** 按鈕（按哪個算哪個），單算一種演算法時大幅減少 CPU 計算負擔。
  - 新增串流進度回報（`checksum-progress` 事件）與即時取消機制（`cmd_cancel_checksum` 搭配 `ChecksumTaskRegistry` 與 `AtomicBool`），計算大檔時可即時檢視進度百分比／位元組數並隨時中止。
  - 將計算結果與進行中任務納入全域記憶體快取（`useAppStore`，以檔案大小與修改時間驗證有效性），切換分頁或重新開啟詳細資訊視窗時皆保留結果與背景進度不流失；右鍵選單「計算 SHA-256 雜湊值」亦整合至同一流程。
  - 每個算出的雜湊值皆支援一鍵複製，並新增常駐單行目標雜湊驗證輸入框，貼上 64 碼 SHA-256 或 32 碼 MD5 時自動忽略大小寫與空白即時比對相符／不相符，若對應演算法尚未計算亦提供一鍵立即計算。
- **目錄變更即時自動重整與壓縮／解壓結果自動選取** (`src-tauri/src/fs_ops.rs`, `src-tauri/src/lib.rs`, `src/App.tsx`, `src/components/FilePane.tsx`, `src/utils/dirWatchMatch.ts`):
  - 將 `FsCacheState` 的 OS 檔案系統監聽器（`notify`）串接至防抖事件發送器（250 ms 靜默防抖、最長 1000 ms 強制刷新、忽略純讀取 `Access` 事件並避免重複監聽），透過 `fs://dir-changed` 事件即時通知前端；無論透過內建壓縮／解壓、系統原生選單（如 7-Zip、Windows「壓縮為 ZIP 檔案」）或外部工具異動當前目錄，皆會自動重整對應面板，免手動按 F5。
  - 強化 `FilePane` 顯式重整改以 `force = true` 強制穿透快取、補齊 `cmd_extract_archive` 輸出目錄快取失效，並於壓縮為 ZIP 或解壓縮完成後自動反白選取新產生的壓縮檔或資料夾。
- **檔案傳輸佇列完整路徑與操作記錄強化** (`src-tauri/src/models.rs`, `src-tauri/src/queue.rs`, `src/components/QueueDrawer.tsx`, `src/types.ts`, `src/i18n/`):
  - 於任務入列時即時快照每個來源項目的正規化路徑、名稱與檔案／目錄類型（`TransferSourceItem`）並記錄完成時間戳記（`completedAtMs`），確保項目在刪除、移至回收筒或搬移後仍能完整追溯。
  - 強化 `QueueDrawer` 卡片介面：明確標示操作動作（複製、搬移、移至回收筒、永久刪除）、執行時間、檔案／目錄圖示與標籤、可反白複製的完整「來源」與「目標」路徑，並為多項目任務提供可展開的逐項路徑清單。

### Fixed
- **WinGet 尚未通過審核前自動乾淨跳過發版提交** (`.github/workflows/release.yml`):
  - 於 `publish-winget` 任務新增前置檢查，先查詢 `microsoft/winget-pkgs` 是否已收錄 `manifests/t/twasa/RustFileManager`；若尚未收錄（HTTP 404）則以 `::notice::` 乾淨跳過 `winget-releaser` 不產生錯誤，待微軟審核收錄後自動恢復提交更新 PR。
- **修復 Windows 系統原生選單點選「內容」報錯問題** (`src-tauri/src/native_context_menu.rs`):
  - 將 Windows 原生選單每次呼叫建立的一次性 STA 執行緒改為常駐型 Shell STA Worker 執行緒（`rfm-win-shell-sta`）並持續執行 `GetMessageW` 訊息迴圈，避免 `IContextMenu::InvokeCommand` 返回後過早銷毀視窗與 `CoUninitialize()`，導致「內容」（`SHMultiFileProperties`）等非同步 Shell 指令因 COM STA Marshaling 失敗而跳出 `"Desktop"` 錯誤對話框（「這個項目的內容無法使用」）。
  - 補上 `GWLP_USERDATA` RAII 保護及 Windows 單元測試，驗證常駐 STA 執行緒／HWND 重用與檔案、目錄空白處皆能正常暴露 `properties` 指令。

## [0.18.0] - 2026-12-21

### Added
- **系統原生右鍵選單整合** (`src-tauri/src/native_context_menu.rs`, `src-tauri/src/lib.rs`, `src/components/ContextMenu.tsx`, `src/App.tsx`, `src/api.ts`, `src/i18n/`):
  - 採用混合模式：保留 RFM 自訂右鍵選單，於選單內新增「系統原生選單...」並支援於 `FilePane` 單選、多選與目錄空白處使用 **`Shift+右鍵`** 直接開啟系統原生選單；壓縮檔虛擬清單 (`ArchivePane`) 與不支援平台則自動隱藏。
  - **Windows**：透過獨立 STA 執行緒與隱藏輔助視窗實作完整 Win32 Shell `IContextMenu` / `IContextMenu2` / `IContextMenu3`（含 `CMF_EXTENDEDVERBS` 延伸項目、owner-drawn 子選單訊息轉發、`GetCursorPos` 多螢幕 DPI 精準定位、RAII COM 資源釋放與 `AtomicBool` 防重複彈出），完整支援 7-Zip、Git/TortoiseGit、VS Code 等第三方擴充。
  - **macOS / Linux**：macOS 提供原生 AppKit `NSMenu`（透過 LaunchServices / `NSWorkspace` 列出開啟方式、Quick Look、簡介與在 Finder 中顯示）；Linux 自動隱藏該選單項目。
  - 僅在使用者實際點選執行系統選單項目時，自動失效目錄快取並重新整理當前目錄；取消關閉則不觸發重整。

## [0.17.0] - 2026-12-18

### Added
- **壓縮檔通用純記憶體預覽協定 (`rfm-archive://`)** (`src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/lib.rs`, `src/components/PreviewPanel.tsx`, `plugins/`):
  - 抽離通用壓縮檔串流讀取與 `ArchivePreviewSessionStore`（SHA-256 快取鍵、256 MiB / 32 項 LRU 淘汰、支援 HTTP `200` / `206 Partial Content` / `416` / `HEAD`）並讓 `read_file_preview` / `read_file_chunk` 支援 `<archive>::<inner>` 虛擬路徑，使圖片、PDF、可拖曳進度的音訊／影片、Markdown、程式碼／純文字與沙盒化外部外掛 (`rfm-plugin/v1`) 皆可免解壓直接於壓縮檔內預覽。
  - 由 `PreviewPanel` 統一處理所有壓縮檔外掛的 `ArchivePasswordPrompt` 密碼解鎖與工作階段記憶體密碼重用。
- **壓縮檔預覽設定對齊、強制載入與系統預設程式開啟** (`src-tauri/src/system_ops.rs`, `src/components/ArchivePane.tsx`, `src/components/PreviewPanel.tsx`):
  - 壓縮檔內部條目全面遵循 `maxPreviewSizeBytes`（預設上限 100 MiB、**強制載入預覽**最高 256 MiB）與副檔名允許／排除清單。
  - 新增受管暫存單檔串流解壓（`extract_single_archive_entry_to_temp`，1 GiB Zip Bomb 上限並於啟動時自動清理殘檔），支援**以系統預設程式開啟**、`ArchivePane` 雙擊／`Enter` 開啟、虛擬條目 MD5/SHA-256/CRC32 校驗計算及終端機／檔案總管定位。

### Changed
- **統一內建外掛 ID (`builtin.*`) 與設定檔 Schema v2 遷移** (`plugins/*/index.ts`, `plugins/*/plugin.json`, `src/store/useAppStore.ts`, `src/components/SettingsModal.tsx`):
  - 將六大內建預覽外掛 ID 統一為 `builtin.image`、`builtin.media`、`builtin.markdown`、`builtin.code`、`builtin.pdf` 與 `builtin.archive`（移除重複的 `VirtualArchiveImageViewer`）。
  - 設定檔匯出升級為 `schemaVersion: 2`，匯入 `schemaVersion < 2` 舊設定時自動將 `rfm.preview.pdf` / `rfm.preview.archive-images` 遷移至新 `builtin.*` ID。

## [0.16.1] - 2026-12-16

### Fixed
- **修正壓縮檔清單面板不支援 `PageUp` / `PageDown` 鍵盤導覽** (`src/components/ArchivePane.tsx`):
  - 統一改用 `computeKeyboardNavigation` 處理壓縮檔清單游標移動，支援 `PageUp` / `PageDown` 依可視高度整頁跳轉（與 `ArrowUp` / `ArrowDown` / `Home` / `End` 一致），並自動將選取項目捲動至可視區域內。

## [0.16.0] - 2026-12-15

### Added
- **自訂色系風格、強調色與跟隨系統主題** (`src/theme/`, `src/types.ts`, `src/store/useAppStore.ts`, `tailwind.config.js`, `src/index.css`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `src/plugins/ExternalPluginFrame.tsx`, `src/i18n/`):
  - 新增 `system`（跟隨系統）主題模式，即時監聽作業系統 `prefers-color-scheme` 切換。
  - 新增 12 套內建色系風格預設（`冷灰 Slate`、`純中性灰`、`北歐 Nord`、`東京夜藍`、`深海 Solarized`、`Catppuccin`、`吸血鬼暗紫`、`霓虹 Synthwave`、`森林 Everforest`、`暖棕 Gruvbox`、`酒紅 Rosé Pine`、`高對比`），每套均提供成對的深／淺色階、切換時自動聯動專屬強調色，並讓捲軸自動跟隨主題色系。
  - 將全站互動 UI 強調色抽離為語意化 `accent-*` CSS 變數（`--rfm-accent-50..950`），提供 10 種內建強調色、自訂色盤（Hex）與一鍵重設配色，完整向後相容持久化至 `settings.json`，並同步傳遞 `themeTokens` 給沙盒化外部外掛。

## [0.15.1] - 2026-12-15

### Fixed
- **支援受密碼保護的壓縮檔瀏覽、圖片預覽與解壓縮** (`src-tauri/Cargo.toml`, `src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/system_ops.rs`, `src-tauri/src/lib.rs`, `src/components/ArchivePasswordPrompt.tsx`, `src/components/ArchivePane.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`):
  - 啟用 `zip` crate 的 `aes-crypto` 功能，完整支援加密 `.zip` / `.cbz`（包含 ZipCrypto 與 WinZip AES-128/256），並同步支援加密 `.7z` / `.cb7` 與 `.rar` / `.cbr` 壓縮檔。
  - 為壓縮檔虛擬目錄讀取、圖片預覽與解壓縮指令加入選用 `password` 參數與標準化 `ARCHIVE_PASSWORD_REQUIRED` / `ARCHIVE_INVALID_PASSWORD` 錯誤碼。
  - 於「壓縮檔清單面板」與「壓縮檔圖片預覽」加入內嵌密碼解鎖表單，解鎖後的密碼僅暫存於本次記憶體中（絕不寫入 `settings.json`），同一壓縮檔內切換圖片或解壓縮皆自動套用。

## [0.15.0] - 2026-12-14

### Added
- **設定介面一鍵從 ZIP 安裝與解除安裝外部外掛** (`src-tauri/src/external_plugins.rs`, `src-tauri/src/lib.rs`, `src/plugins/externalHost.ts`, `src/components/SettingsModal.tsx`, `src/i18n/`):
  - 新增 `cmd_install_external_plugin_with_dialog` 與 `cmd_uninstall_external_plugin` 指令，內建 Zip Slip 路徑穿越防護、Zip Bomb／容量上限防護（壓縮檔 50 MiB、解壓上限 100 MiB、最多 500 項目）、暫存區先驗證 `plugin.json` 與入口檔再原子替換升級，以及內建外掛 ID 防冒用檢查。
  - 於「設定 → 獨立外掛」新增 **從 ZIP 安裝外掛** 按鈕與外部外掛卡片的 **解除安裝** 按鈕（完整支援 `en` 與 `zh-TW`），同時相容巢狀資料夾與扁平式 `.zip` / `.rfmp` 壓縮檔，安裝後自動熱載入生效。

## [0.14.0] - 2026-12-14

### Added
- **沙盒化外部外掛宿主 (`rfm-plugin/v1`)** (`src-tauri/src/external_plugins.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src/plugins/ExternalPluginFrame.tsx`, `src/plugins/externalHost.ts`, `src/plugins/registry.ts`, `src/components/PreviewPanel.tsx`, `src/components/SettingsModal.tsx`):
  - 新增 Rust 外部外掛探索引擎（掃描 `<app_dir>/plugins/<dir>/plugin.json`，支援 `RFM_PLUGINS_DIR` 環境變數覆寫）與 `plugin.json` 安全驗證（`apiVersion: 1`、`builtin.*` ID 防冒用、副檔名正規化、路徑穿越防護），並註冊專屬 `rfm-plugin` 自訂協定提供外掛靜態資源與嚴格的 iframe CSP（禁止網路存取與 Tauri IPC）。
  - 新增 `cmd_list_external_plugins`、`cmd_reload_external_plugins` 與 `cmd_open_plugins_dir` 指令，讓獨立開發打包的預覽外掛（例如 Office／OpenOffice 文件預覽外掛）可在不更新主體版本的情況下熱載入與獨立更新。
  - 新增 `ExternalPluginFrame`（`<iframe sandbox="allow-scripts">`）實作 `rfm-plugin/v1` `postMessage` 通訊協定（`ArrayBuffer` 零拷貝傳輸、`maxFileSizeBytes` 容量防護、深／淺主題與語系即時同步、`notify` 與由主程式控管的 `open-external`），並於「設定 → 獨立外掛」新增 **重新掃描外掛**、**外掛目錄** 按鈕與載入診斷警告。

## [0.13.1] - 2026-12-14

### Fixed
- **Windows 掛載 SMB/CIFS 網路磁碟機 UNC 路徑解析修正** (`src-tauri/src/models.rs`, `src-tauri/src/fs_ops.rs`):
  - 修正 `normalize_path_str` 僅移除 Windows verbatim 前綴 `\\?\` 導致 `\\?\UNC\server\share` 變成無效相對路徑 `UNC/...`、開啟網路磁碟機時回報「Path does not exist: UNC/...」的問題，改為正確轉換為 `//server/share`。
  - 讀取對映網路磁碟機（例如 `Z:/...`）時，若 `canonicalize()` 展開為 `\\?\UNC\...`，改為保留原本的磁碟代號路徑，確保上方路徑列與上一層導覽維持在原磁碟代號下。

## [0.13.0] - 2026-12-13

### Added
- **深色／淺色（白底）主題即時切換** (`src/types.ts`, `src/store/useAppStore.ts`, `tailwind.config.js`, `src/index.css`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `src/components/ImageFullscreenModal.tsx`):
  - 在預設深色（黑底）主題之外新增淺色（白底）主題，透過 CSS 變數驅動 Tailwind 中性色階（`html.light` / `html.dark`），搭配高對比文字／強調色與淺色捲軸，同時保留全螢幕圖片檢視器為深色背景（`data-rfm-always-dark="true"`）。
  - 於頂部工具列右側新增一鍵主題切換按鈕（太陽／月亮圖示）並於「設定 → 外觀與偏好」新增介面主題選擇器，變更自動持久化寫入 `settings.json` 並支援匯出／匯入與出廠重置（完整支援 `en` 與 `zh-TW` 雙語）。

### Changed
- **檔案列表欄位分隔線與拖拉把手視覺強化** (`src/components/FilePane.tsx`, `src/i18n/`):
  - 詳細列表標題列（名稱、大小、類型、修改日期）新增常駐可見的垂直分隔線與加寬至 `12px` 的拖拉熱區；滑鼠移入或拖曳時高亮藍色導引線並鎖定 `col-resize` 游標、提供拖曳／雙擊還原寬度提示，且列表各欄同步顯示垂直對齊格線。

## [0.12.0] - 2026-12-12

### Changed
- **單欄主視圖與獨立唯讀壓縮檔清單面板** (`src/components/ArchivePane.tsx`, `src/App.tsx`, `src/store/useAppStore.ts`, `src/components/ContextMenu.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`):
  - 移除一般用途雙欄並排模式（`F6`、工具列雙欄切換與右鍵「在另一側面板開啟」），改為專注的單一主面板搭配分頁、側邊欄捷徑，並於主檔案清單與預覽面板之間提供獨立的唯讀 **壓縮檔清單面板 (`ArchivePane`)**。
  - 舊版 `settings.json` 若包含 `dualPaneEnabled` 或 `panes.right` 欄位，匯入時仍會安全相容且不報錯。

### Fixed
- **全螢幕圖片預覽不透明背景與長按方向鍵外洩修正** (`src/components/ImageFullscreenModal.tsx`, `plugins/archive-images/ArchiveImagePreviewComponent.tsx`, `plugins/image/ImagePreviewComponent.tsx`):
  - 將全螢幕燈箱背景與頂部控制列改為 100% 不透明實色（`bg-black` / `bg-slate-950`），不再透出底層主視窗。
  - 非同步載入壓縮檔下一張圖片時維持 `ImageFullscreenModal` 掛載並於內層顯示載入／錯誤狀態，同時對方向鍵與導覽鍵呼叫 `stopImmediatePropagation()`，修正長按 `ArrowUp` / `ArrowDown` 時事件外洩至主檔案列表而跳出全螢幕與關閉壓縮檔面板的問題。
- **關閉壓縮檔清單後側邊欄導航失效** (`src/components/ArchivePane.tsx`, `src/store/useAppStore.ts`):
  - 修正點選壓縮檔面板上一層目錄（`↑`）關閉後，焦點殘留於隱藏右側面板，導致點擊左側快速存取、書籤與磁碟機時主面板毫無反應、僅預覽面板顯示 `No file selected` 的問題。
  - 於壓縮檔根目錄點選 `↑` 或 `×` 關閉面板後，會記憶目前選取狀態不再自動重彈；主面板切換目錄時亦會自動收起壓縮檔面板。

## [0.11.0] - 2026-12-11

### Added
- **壓縮檔雙欄瀏覽與圖片預覽外掛 (`rfm.preview.archive-images`)** (`plugins/archive-images/`, `src-tauri/src/archive_preview.rs`, `src-tauri/src/fs_ops.rs`, `src/utils/previewPolicy.ts`):
  - 選取或開啟 `.zip`、`.cbz`、`.7z`、`.cb7`、`.rar`、`.cbr`、`.tar`、`.tar.gz`、`.tgz` 壓縮檔時，一律自動於右側副窗格開啟其虛擬檔案清單（`<archive>::<inner_path>`），左側主窗格永遠維持一般檔案瀏覽；於壓縮檔根目錄按上一層（`↑` 或 `Backspace`）會自動關閉該壓縮檔分頁／窗格。
  - 新增 Rust 虛擬壓縮檔目錄讀取（`fs_ops.rs` + `archive_preview.rs`）與 `cmd_list_archive_images` / `cmd_read_archive_image`（整合 `zip`、`tar`、`flate2`、`sevenz-rust2` 與 `unrar`），支援自然數字排序、過濾 `__MACOSX`/`._*`、Zip Slip 路徑驗證、條目數上限（10,000）與單張圖片安全容量上限（預設 20 MiB）。
  - 於壓縮檔窗格點選圖片時，右側預覽面板專注呈現完整大圖檢視器（縮放 / Fit、解析度與 LRU 快取），並透過 `bypassSizeLimit` 策略支援大型壓縮檔。
- **檔案清單可調整欄寬與圖片全螢幕預覽** (`src/components/FilePane.tsx`, `src/components/ImageFullscreenModal.tsx`, `src/store/useAppStore.ts`, `plugins/image/ImagePreviewComponent.tsx`):
  - 詳細列表模式（名稱、大小、類型、修改時間）新增類似 Windows 檔案總管的拖曳調整欄寬手把（雙擊分隔線重設預設值），並自動持久化儲存至 `settings.json`。
  - 一般圖片與壓縮檔內圖片預覽皆新增全螢幕燈箱檢視模式（點擊全螢幕按鈕或雙擊圖片開啟，全螢幕下支援方向鍵與 `Home`/`End` 切換圖片、非被動滾輪縮放不觸發捲動與 `Esc` 離開）。

### Changed
- **發行產物檔名加入明確作業系統識別碼** (`.github/workflows/release.yml`, `scripts/generate-package-manifests.mjs`):
  - 統一所有 GitHub Release 產物檔名加上 `win` / `macos` / `linux` 標記（`Rust.File.Manager_<ver>_win_x64.msi`、`Rust.File.Manager_<ver>_win_x64_portable.zip`、`Rust.File.Manager_<ver>_macos_aarch64.dmg`、`Rust.File.Manager_<ver>_macos_x64.dmg`、`Rust.File.Manager_<ver>_linux_amd64.AppImage`、`Rust.File.Manager_<ver>_linux_amd64.deb`），並同步更新 Scoop / Homebrew / WinGet 套件清單產生器。

## [0.10.1] - 2026-12-09

### Security
- **升級 Rust 相依套件 `serde_json` 修補安全漏洞** (`src-tauri/Cargo.lock`):
  - 將 `serde_json` 由 `1.0.154` 升級至 `1.0.157`，解決 `RUSTSEC-2026-0649`（RawValue Map 反序列化驗證略過）與 `RUSTSEC-2026-0650`（解析不受信任 JSON `Value` 堆疊溢位）兩項安全公告。

### Fixed
- **右鍵選單視窗邊界修正** (`src/components/ContextMenu.tsx`):
  - 右鍵選單改為量測實際尺寸，游標靠近視窗下緣/右緣時自動向上/向左展開，避免選單超出視窗導致部分項目無法點擊；選單高於視窗時改為捲動。
- **修正 CI RustSec 相依性掃描權限不足問題** (`.github/workflows/ci.yml`):
  - 維持工作流頂層最小權限（`contents: read`），僅於 `security-audit` job 補上 job-level `checks: write`，使 `rustsec/audit-check` 在 `push` 至 `main` 時能正常透過 GitHub Checks API 回寫報告，解決 `403 Resource not accessible by integration` 失敗。

## [0.10.0] - 2026-12-07

### Added
- **預覽副檔名閘門（額外允許／強制排除清單）與按需純文字預覽** (`src/utils/previewPolicy.ts`, `src/components/PreviewPanel.tsx`, `src/components/SettingsModal.tsx`, `src/store/useAppStore.ts`, `src/i18n/`):
  - 自動預覽改為僅對已啟用內建外掛與使用者自訂之「額外允許副檔名（`previewAllowedExtensions`）」觸發；「強制排除副檔名（`previewExcludedExtensions`）」優先權最高，命中時一律略過自動讀檔。
  - 點選未在允許清單（如超大 `.efu` 純文字索引檔）或已排除之檔案時完全不讀取檔案內容，即時呈現檔案中繼資料與快捷卡片，提供「以純文字預覽（首屏 64 KB）」（含二進位 Null Byte 防護）、「加入允許／移出排除」與「以預設程式開啟」。
  - 於「設定 → 外掛」新增兩組標籤式副檔名規則編輯器，支援自動正規化、雙清單互斥與 `settings.json` 持久化／匯出／匯入（完整支援 `en` 與 `zh-TW` 雙語）。
  - 新增完整單元與 React 元件整合測試（`src/utils/previewPolicy.test.ts`、`src/components/PreviewPanel.integration.test.tsx`）。

### Changed
- **大檔案零卡頓 64 KB 分段串流預覽與零浪費 I/O 管線** (`src/components/PreviewPanel.tsx`, `src/plugins/builtin/CodePreviewPlugin.tsx`, `src-tauri/src/fs_ops.rs`):
  - 所有文字預覽（含自動預覽、手動純文字預覽與超額強制載入）一律限制首屏僅讀取 **64 KB**（搭配每次「載入更多 `+64 KB`」），徹底根除點選 11 MB `.efu`、`.log`、`.csv` 時因巨量 IPC 傳輸與 `<pre>`／`<table>` 排版導致的介面凍結。
  - 將 `maxPreviewSizeBytes` 上限檢查前移至呼叫 `cmd_read_file_preview` 之前，圖片／影音／PDF 外掛完全略過後端位元組讀取，並加入 `100 ms` 選取防抖避免方向鍵快速切換時重複請求。
  - 修正 `CodePreviewPlugin` 以明確文字／程式碼副檔名清單與常見無副檔名檔案（`Dockerfile`、`Makefile`、`LICENSE`、`README`、`.gitignore`、`.env`）取代原本寬鬆的 `kind === "document"` 判斷，不再誤判 `.docx`/`.xlsx`/`.pptx`/`.pdf` 二進位檔；同時針對純文字／資料格式、超長單行（> 1,000 字元）與超過 2,000 行自動跳過 Regex 語法高亮。
  - Rust 後端 `read_file_preview` 與 `read_file_chunk` 新增 UTF-8 多位元組字元邊界安全截斷（`trim_incomplete_utf8_tail`），跨區塊載入繁體中文與 Emoji 不再出現 `U+FFFD` 亂碼。

## [0.9.0] - 2026-12-04

### Security
- **移除執行期動態外部 JS 外掛並收緊 WebView CSP** (`src-tauri/tauri.conf.json`, `plugins/pdf/PdfPreviewComponent.tsx`, `src/plugins/`):
  - 移除執行期載入外部 `.rfmp`/`.zip` JavaScript 外掛機制（拔除 `new Function`、`window.RFM.TauriCore` 與 `plugins_ops.rs`），完整保留 5 大編譯期靜態內建預覽器（PDF、圖片/SVG、影音、Markdown、程式碼）及設定頁開關。
  - 將 Tauri CSP 收緊為 `script-src 'self'`（移除 `'unsafe-eval'`、`asset:`、`blob:`）、`object-src 'none'`、`frame-src 'self' blob:`；自 `assetProtocol.scope` 移除 SMB/UNC 萬用路徑（`\\*`、`\\?\UNC\**`）。
  - `PdfPreviewComponent` 強制檢查 `%PDF-` 檔頭簽章，並移除驗證/載入失敗時回退至原始 `assetUrl` 的不安全降級。
- **純 Rust 安全壓縮與解壓縮引擎** (`src-tauri/src/system_ops.rs`, `src-tauri/Cargo.toml`):
  - 以純 Rust 套件 `zip` (v9)、`tar`、`flate2` 全面取代外部 `tar` CLI 呼叫，原生安全支援 `.zip`、`.tar`、`.tar.gz`、`.tgz`。
  - 根除 `-` 開頭檔名參數注入、TOCTOU 競態、Symlink/Hardlink Slip 與 Zip Bomb（實作 50,000 筆條目與 4 GiB 解壓總容量串流上限）。
- **顯式可攜模式 (`portable.flag`) 與後端 OS/IPC 邊界加固** (`src-tauri/src/logger.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/clipboard_ops.rs`, `src-tauri/src/fs_ops.rs`, `src-tauri/src/queue.rs`):
  - 可攜模式改為須在執行檔同層放置 `portable.flag`（Portable ZIP 與 Scoop 安裝包自動內附）或設定 `RFM_PORTABLE=1` 才啟用，防範於 `Downloads/` 執行遭同目錄劫持。
  - 修補 macOS `osascript` 命令注入（改由 `-- <argv>` 傳參）、Linux 剪貼簿改以 `stdin` 寫入（`wl-copy`/`xclip`）、補齊 Windows FFI `GlobalFree`/`GlobalSize` 邊界檢查，並以 `windows-sys` 取代手寫 Win32 `extern "system"` 宣告。
  - 限制 `read_file_preview` 的 `max_bytes` 上限於 `[1 KiB, 100 MiB]`、限制直接 `cmd_save_config_file`/`cmd_load_config_file` IPC 僅能操作預設設定檔（自訂匯入/匯出統一經由 OS 原生對話框），且刪除/傳輸優先檢查 `symlink_metadata` 不誤刪符號連結目標。
- **CI/CD 與軟體供應鏈安全** (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `src-tauri/Cargo.lock`):
  - CI 新增 `security-audit` 任務（`npm audit --omit=dev --audit-level=high` 與 SHA 釘選之 `rustsec/audit-check`），並升級 `zip`、`lru`、`cookie`、`url`、`pin-project-lite` 清零所有 RustSec 安全公告。
  - 將第三方 `vedantmgoyal9/winget-releaser` 釘選至完整 Commit SHA，並將 `release.yml` 推送 Scoop/Homebrew 的憑證由 URL 內嵌改為 `http.extraHeader` 傳遞。

## [0.8.1] - 2026-12-04

### Added
- **React UI 元件互動整合測試** (`src/components/FilePane.integration.test.tsx`, `src/components/Sidebar.integration.test.tsx`, `src/components/ContextMenu.integration.test.tsx`):
  - 導入 `happy-dom` 與 `@testing-library/react`，針對真實 DOM 生命週期與過往回歸缺陷建立整合測試：非同步返回父目錄游標恢復競態、亂序目錄載入防護、鎖定分頁雙擊自動開新分頁、側邊欄磁碟與剩餘空間即時刷新、免重啟 `en` ↔ `zh-TW` 即時語系切換，以及強型別 `ContextMenuActionId` 派發。
- **Windows 免安裝 `.zip` 產物與三大套件管理器自動化發佈** (`scripts/generate-package-manifests.mjs`, `scripts/generate-package-manifests.test.mjs`, `.github/workflows/release.yml`, `README.md`, `README.zh-TW.md`):
  - Release CI 自動打包並上傳 `Rust.File.Manager_<version>_x64_portable.zip`（內含 `rust-file-manager.exe` 與 `LICENSE`），同步納入 `SHA256SUMS.txt`。
  - 新增跨平台 manifest 生成器、單元測試與下游自動推送工作流，支援 **Scoop**（`twasa/scoop-bucket`）、**Homebrew Cask**（`twasa/homebrew-tap`）與 **WinGet**（`twasa.RustFileManager`），並採最小權限 Secret 隔離與未設定自動安全略過機制。
- **發佈前 Windows MSI 與 Portable 實機煙霧測試** (`.github/workflows/release.yml`):
  - 於上傳前實測 Portable `.zip` 結構與 PE 標頭完整性，並透過 `msiexec /i ... /qn` 實測靜默安裝、安裝檔驗證與 `msiexec /x ... /qn` 靜默反安裝。

### Changed
- **平行化 CI 工作流與嚴格 Clippy 閘門** (`.github/workflows/ci.yml`, `src-tauri/src/`):
  - 將 CI 拆分為三軌平行 Job（`frontend` 跑於 `ubuntu-latest`、`rust-windows` 跑於 `windows-latest`、`rust-linux` 跑於 `ubuntu-22.04`），加入 `concurrency` 自動取消舊 run、明確 `timeout-minutes`、`cargo clippy --all-targets -- -D warnings`，並升級至支援 Node 24 的 `actions/checkout@v7` 與 `actions/setup-node@v7`。
  - 清除 `logger.rs`、`plugins_ops.rs`、`queue.rs`、`system_ops.rs` 與 `fs_ops.rs` 內所有既有 Clippy 警告。
- **原子化 Draft-First 發佈流水線** (`.github/workflows/release.yml`):
  - 改採 `prepare-release`（版號一致性防呆 + 建立單一 Draft Release）➔ 4 平台平行建置（本地正規化檔名免重複下載上傳）➔ `finalize-release`（驗證全部 6 件跨平台產物齊全 + 產生 `SHA256SUMS.txt` + 一次性公開），徹底杜絕單一平台失敗導致半成品曝光。

## [0.8.0] - 2026-12-03

### Added
- **全端國際化多語系完整覆蓋 (`en` & `zh-TW`)** (`src/i18n/`, `src/components/`, `src/App.tsx`, `plugins/`, `src/plugins/`):
  - 完成全部核心 UI 介面、彈窗、右鍵選單、工具列、Toast 通知與內建預覽外掛（圖片、影音、Markdown、程式碼、PDF）之雙語國際化，支援切換語系即時生效且無須重啟。
  - 前端依結構化欄位動態在地化快速存取（依 `id`）、`(Local Disk)` 磁碟標籤、`EntryKind` 檔案類型與傳輸佇列完成摘要。
- **Host SDK v1.1.0 國際化介面開放** (`src/plugins/hostSdk.ts`):
  - 於 `window.RFM` 開放 `useTranslation`、`getEffectiveLanguage` 與 `formatI18n`，供內建與外部 `.rfmp` 預覽外掛即時響應語系切換。
- **自動化 i18n CI 防呆測試** (`src/i18n/noHardcodedCjk.test.ts`):
  - 新增 Vitest 靜態守門測試，自動掃描 `src/`、`plugins/` 與 `src-tauri/src/` 非測試程式碼，杜絕任何寫死中文字串流落於 `src/i18n/locales/zh-TW.ts` 之外。

### Changed
- **強型別右鍵選單動作派發重構** (`src/components/ContextMenu.tsx`, `src/App.tsx`):
  - 將右鍵選單事件派發從比對中文顯示文字重構為強型別 `ContextMenuActionId` 聯合型別，確保所有語系下右鍵功能 100% 穩定運作。
- **Rust 後端錯誤與結構化日誌全英文標準化** (`src-tauri/src/`):
  - 將底層後端錯誤訊息、系統檔案對話框標題與結構化診斷日誌 (`logs/rfm.jsonl`) 統一改為純英文，提升除錯與跨國回報一致性。
- **Playwright 示範錄製腳本無語系相依選取器** (`scripts/record-demo.mjs`, `src/components/`, `src/App.tsx`):
  - 將 `scripts/record-demo.mjs` 中的中文按鈕與提示文字選取器全面改為穩定的 `data-testid` 與 `data-context-action` 屬性，於英文與繁中介面皆可穩定執行。

## [0.7.2] - 2026-12-02

### Added
- **側邊欄磁碟清單與剩餘空間即時更新 (Real-Time Drives & Free Space Refresh)** (`src/utils/systemLocations.ts`, `src/utils/systemLocations.test.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/i18n/`):
  - 補齊磁碟與掛載點即時刷新機制：於按 `F5` 重新整理、背景檔案複製/搬移/刪除完成、視窗切回焦點（`focus` / `visibilitychange`）以及視窗可見時每 5 秒輕量背景輪詢自動更新磁碟列表（含外接硬碟與 RAM Disk）與可用空間，並透過結構比對僅在資料實際異動時重繪。
  - 於側邊欄「磁碟代號與裝置」標題右側新增手動重整按鈕。
- **Playwright + WebView2 CDP 全自動功能展示錄製腳本** (`scripts/record-demo.mjs`, `scripts/demo-fixture.mjs`, `scripts/demo-fixture.test.mjs`, `package.json`, `README.md`, `README.zh-TW.md`):
  - 新增 `npm run demo:record`，自動於獨立暫存沙盒建立乾淨無隱私之 `DemoWorkspace` 示範目錄（含 Markdown、Rust 程式碼、SVG 圖卡與 4 MB 測試檔）並與使用者本機 `settings.json` 完全隔離。
  - 透過 WebView2 CDP 與 `ffmpeg` 自動演練並錄製全部 10 大核心場景（Markdown/SVG/程式碼預覽、打字跳轉、回上層游標記憶、鎖定分頁、網格檢視、批次改名、批次書籤、雜湊校驗、雙欄傳輸佇列與外掛設定），一次產出 MP4、GIF 與 10 張高解析截圖。

### Changed
- **自動化 GitHub Release 更新說明擷取 (Automated Release Notes from CHANGELOG)** (`.github/workflows/release.yml`, `scripts/extract-changelog.mjs`):
  - 新增跨平台 Node.js 腳本 `scripts/extract-changelog.mjs` 與對應單元測試，於發布工作流自動從 `CHANGELOG.md` 擷取該版號之 `Added` / `Fixed` / `Changed` 完整變更紀錄並填入 GitHub Release 頁面說明，取代過往固定單行預設字串。
- **預設英文更新日誌與雙語切換列 (English-Default Changelog & Bilingual Switcher)** (`CHANGELOG.md`, `CHANGELOG.zh-TW.md`):
  - 將主 `CHANGELOG.md` 統一改為英文，供 GitHub Releases 自動擷取與國際社群檢視，並於 `CHANGELOG.zh-TW.md` 保留完整繁體中文更新紀錄與頂部語言切換連結。
- **發布產物 `SHA256SUMS.txt` 自動校驗檔與簽章聲明更新** (`.github/workflows/release.yml`, `README.md`, `README.zh-TW.md`, `CODE_SIGNING.md`):
  - 於 `.github/workflows/release.yml` 新增 `publish-checksums` 後置任務，待全平台建置與檔名正規化完成後自動計算並上傳涵蓋所有產物之 `SHA256SUMS.txt`。
  - 移除 `README.md`、`README.zh-TW.md` 與 `CODE_SIGNING.md` 中尚未核准之 SignPath Foundation 署名條文，改以誠實說明目前簽章現況與校驗方式。

## [0.7.1] - 2026-12-01

### Fixed
- **修復進入子目錄再返回上層時游標未記住位置之競態缺陷 (Parent Cursor Restoration Race Fix)** (`src/utils/focusRestoration.ts`, `src/components/FilePane.tsx`, `src/store/useAppStore.ts`, `src/App.tsx`):
  - 修正返回父目錄當下 `FilePane` 尚未載入新目錄前，因舊子目錄 `listing` 尚未切換而誤判目標不存在並提早清空 `pendingFocusPath` 之 React 生命週期競態問題。
  - 新增 `loadedPath` 請求來源路徑比對與請求序號 (`loadRequestIdRef`) 防護，確保僅在父目錄真正載入完成後才選取並置中捲動至剛退出的子目錄（並支援 symlink / junction 規範化路徑回退比對）。
  - 補齊 `Alt+Left` / `Alt+Right` 鍵盤歷史導覽捷徑、修正 POSIX 根目錄 `/` 返回邏輯，並於 `goBack` / `goForward` 時同步清空搜尋過濾條件以免遮蔽目標目錄。

## [0.7.0] - 2026-12-01

### Added
- **回到上一層目錄游標位置記憶 (Parent Navigation Cursor Memory)** (`src/types.ts`, `src/store/useAppStore.ts`, `src/components/FilePane.tsx`, `README.md`):
  - 進入子目錄後，無論透過工具列「上一層目錄 (Backspace)」、鍵盤快捷鍵、路徑麵包屑或「上一頁 (Alt+Left)」返回父目錄，游標與焦點選取皆會自動定位並停留於剛退出的子目錄項目上。
  - 虛擬列表 (`rowVirtualizer.scrollToIndex` / `scrollIntoView`) 自動滾動至該項目所在位置，免除在巨量檔案目錄中重新尋找位置的困擾。
- **多選目錄右鍵批次新增書籤 (Batch Bookmarking)** (`src/components/ContextMenu.tsx`, `src/store/useAppStore.ts`, `src/App.tsx`, `src/i18n/`, `README.md`):
  - 在檔案列表中多選項目且包含資料夾時，右鍵選單動態呈現「將選取的 N 個目錄加入書籤」動作項目。
  - 支援大小寫不敏感之智慧路徑去重，並自動持久化寫入磁碟 `settings.json`。
- **單元測試與國際化對齊** (`src/store/useAppStore.test.ts`, `src/i18n/`):
  - 補齊 `findDirectChildPath`、`pendingFocusPath` 與 `addBookmarks` 去重測試。
  - 擴充繁中與英文多語系翻譯字典與型別宣告。

## [0.6.0] - 2026-11-30

### Added
- **鎖定分頁路徑固定防護、導航自動開新分頁與智慧路徑去重 (Locked Tab Fixed Path & Auto-New Tab & Path Deduplication)** (`src/store/useAppStore.ts`, `src/components/FilePane.tsx`, `src/components/TabBar.tsx`, `src/App.tsx`, `README.md`):
  - 當分頁處於鎖定狀態時，禁止在原地變更其瀏覽路徑，並停用上一頁 / 下一頁歷史導航按鈕，實現路徑絕對凍結。
  - 在鎖定分頁中點選子資料夾、上一層目錄或側邊欄捷徑時，自動建立新分頁並緊鄰插入於目前鎖定分頁後方，同時繼承標籤色彩。
  - 內建智慧路徑去重 (Path Deduplication) 機制：切換或開啟分頁時，若目前面板已有指向相同路徑之分頁，自動平滑切換至既有分頁，杜絕無限膨脹的重複分頁。
  - 於 `useAppStore.test.ts` 新增 7 項完整單元測試覆蓋鎖定導航、歷史攔截與路徑正規化去重邏輯。

### Fixed
- **徹底修復雲端發布流程 Windows MSI 檔名後綴問題 (Release Workflow MSI Filename Normalization)** (`.github/workflows/release.yml`, `src-tauri/tauri.conf.json`):
  - 將 `tauri.conf.json` 中之 WiX `language` 從陣列 `["zh-TW"]` 改為單一字串 `"zh-TW"`，防止 WiX bundler 強制附加多語言尾綴。
  - 在 `release.yml` 之 `tauri-action` 加入 `releaseAssetNamePattern: "[name]_[version]_[arch].[ext]"`，確保雲端產物名稱統一為標準無語系後綴之 `Rust.File.Manager_<version>_<arch>.msi`。
  - 將 `releaseDraft` 設為 `false`，發布流程完成後即時公開。

## [0.5.0] - 2026-11-30

### Added
- **多國語系 (i18n) 支援 (Traditional Chinese & English)** (`src/i18n/`, `src/store/useAppStore.ts`, `src/components/SettingsModal.tsx`, `src/components/Sidebar.tsx`, `src/components/TabBar.tsx`):
  - 建立輕量且完全型別安全（Type-Safe）的 i18n 模組，預設支援繁體中文 (`zh-TW`) 與英文 (`en`)。
  - 支援瀏覽器與作業系統語系自動偵測 (`navigator.language`)。
  - 於全域設定視窗「外觀與偏好 (Appearance)」新增介面語言切換器，即時切換、持久化儲存並聯動更新分頁、側邊欄與視窗文字。
  - 新增 `src/i18n/i18n.test.ts` 單元測試覆蓋多語系鍵值對齊、字串插值與回退機制。
- **引入 `rust-common` Git Submodule 與統一套件建置架構 (Unified Packaging & CI/CD Framework)** (`common/`, `scripts/build-release.ps1`, `scripts/build-local.ps1`, `scripts/manage-code-signing.ps1`, `.github/workflows/`):
  - 掛載 `twasa/rust-common` 為 Git Submodule (`common/`)。
  - 建置腳本全面整合 `BuildCore.psm1` 核心模組，統一環境修補與 SHA256SUMS.txt 計算。
  - GitHub Actions CI/CD 工作流重構，採用共通 Composite Actions (`./common/actions/setup-rust` 與 `./common/actions/code-sign`)。

### Fixed
- **修復數位代碼簽署呼叫參數與 TrustedPublisher 信任支援 (Code Signing & Trust Alignment)** (`common/`):
  - 更新 `rust-common` 子模組，修正 `BuildCore.psm1` 呼叫代碼簽章參數匹配問題，確保產物 Authenticode 數位簽名正確寫入。
  - 支援自動配置 `TrustedPublisher`（受信任發行者）與 `LocalMachine` 電腦層級信任，徹底消除 MSI 安裝時之 UAC 未知發行者黃色警告。

## [0.4.2] - 2026-11-29

### Added
- **自訂多平台應用程式圖示 (Custom Application Icons)** (`src-tauri/icons/*` & `src-tauri/tauri.conf.json`)：
  - 導入高解析度轉換之全套系統圖示（包含 Windows `.ico`、macOS `.icns` 與 Linux 多尺寸 `.png` 及行動平台資產），支援安裝套件在各系統建立之桌面捷徑、開始功能表、工作列與應用程式啟動器顯示專屬視覺圖示。

### Changed
- **去除 Windows MSI 安裝套件檔名中多餘之語系後綴 (Normalize MSI Artifact Filename)** (`scripts/build-release.ps1` & `scripts/build-release.sh`)：
  - 於本地自動發布打包腳本匯出 Windows MSI 安裝套件至 `release-artifacts/` 時，自動正規化檔名並去除 Tauri WiX bundler 附加之 `_zh-TW` / `_en-US` 語系後綴，產物統一為純粹的 `Rust File Manager_<version>_<arch>.msi`，同時完整保留安裝導引精靈之繁體中文介面。

## [0.4.1] - 2026-11-28

### Fixed
- **修復多媒體預覽控制列多餘之 Web 下載選項與防護 (Media Preview Controls Hygiene)** (`plugins/media/MediaPreviewComponent.tsx` & `src/previewControlsClean.test.ts`)：
  - 於 `<video>` 與 `<audio>` 標籤中配置 `controlsList="nodownload"` 與 context menu 右鍵選單攔截，徹底去除原生控制列更多選項 (⋮) 中的「下載」按鈕，確保本地播放器控制項體驗純粹。
- **恢復受密碼保護 PDF 於預覽窗格之即時解鎖輸入互動 (PDF Password-Protected Preview Restore)** (`src-tauri/src/lib.rs` & `plugins/pdf/PdfPreviewComponent.tsx`)：
  - 移除破壞密碼輸入互動之實驗性旗標（`--enable-features=msPdfEnableAsPreview`），完整恢復微軟 Edge WebView2 原生 PDF 密碼輸入對話框，確保受密碼保護之 PDF 檔案能直接在預覽窗格中解鎖檢視。
  - 前端 PDF 嵌入 URL 強化完整工具列抑制參數（`#toolbar=0&navpanes=0&scrollbar=0&statusbar=0&messages=0`）與右鍵選單攔截。
- **修復系統安裝版 (MSI / Program Files) 因唯讀權限導致設定檔 (settings.json) 無法持久化之缺陷 (Dual-Mode Portable / Installed Storage)** (`src-tauri/src/logger.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/plugins_ops.rs`)：
  - 新增目錄寫入權限探測函式 (`is_directory_writable`)，自動識別當前執行環境為「免安裝可攜模式 (Portable)」或「系統唯讀安裝模式 (Installed)」。
  - 若執行檔目錄具備寫入權限（如放於隨身碟或自訂工具目錄），維持 Portable 原生設計將設定檔與日誌存放於同層；若為系統唯讀目錄（如安裝於 `C:\Program Files`），自動回退導向至使用者標準資料目錄（Windows: `%LOCALAPPDATA%\rust-file-manager\settings.json`）。
  - 若安裝版使用者目錄尚無設定檔但執行檔同層附帶範本時自動複製初值，外掛系統亦同步支援同時掃描系統內建外掛與使用者自訂外掛目錄。
- **修復書籤載入時特定工作區路徑遭錯誤刪除之倒退缺陷 (Bookmark Persistence & Whitelist Purge Fix)** (`src/store/useAppStore.ts` & `src/store/useAppStore.test.ts`)：
  - 徹底移除 `importConfigJson` 中過時之硬編碼路徑過濾邏輯（早期為清理 v0.1 硬編碼工作區遺留的 `filter(b => b.path !== "D:/devops_workspace" ...)`）。
  - 改採健全結構校驗（確保每個書籤具備合法的字串型別 `label` 與 `path`），確保使用者新增之任何路徑（包含本機工作區、磁碟根目錄或任意工具目錄）在視窗重啟後均可完整保留不丟失。
  - 同步修復 `removeBookmark` 對 Windows 反斜線路徑之正規化相容性，並補齊 5 項書籤生命週期、重複防護、路徑匯出匯入與髒資料過濾之單元測試。

### Changed
- **Windows 安裝程式優化為純 MSI 安裝包 (Pure MSI Installer & Custom Install Directory)** (`src-tauri/tauri.conf.json` & `README.md` & `.github/workflows/release.yml`)：
  - 設定 `bundle.targets` 為 `["msi", "deb", "appimage", "dmg"]`，在 Windows 平台上全面以標準 Windows Installer (`.msi`) 取代 NSIS (`-setup.exe`)，實現單一 `.msi` 乾淨封裝。
  - 啟用 WiX 原生 `WixUI_InstallDir` 介面導引，在安裝過程中主動詢問使用者自訂目標安裝目錄（具備「瀏覽 (Browse...)」選擇路徑對話框），並於安裝完成時顯示成功摘要資訊。
  - 設定 WiX 語系支援 `zh-TW` 與 `en-US`，提供更親和的安裝體驗。
- **發布打包流程純粹化 (`scripts/build-release.ps1`, `scripts/build-release.sh`, `package.json`)**:
  - `build-release.ps1` 與 `build-release.sh` 預設專注打包平台官方系統安裝包：Windows 平台打包輸出單一 MSI 安裝包 (`*.msi`)，Linux 輸出 `.deb`、`.rpm` 與 `.AppImage`，macOS 輸出 `.dmg`。
  - 預設不再同時將免安裝單一執行檔重複傾印至 `release-artifacts/`，如需免安裝版可顯式傳入 `-PortableOnly` 或 `-IncludePortable`。
  - 確保 Windows 平台執行 `build-release.ps1` 時交付目錄 (`release-artifacts/`) 純粹僅含單一 `.msi` 與 `SHA256SUMS.txt`。

## [0.4.0] - 2026-11-27

### Added
- **WebView2 資料目錄隔離與可攜式環境 (WebView2 User Data Directory Isolation)** (`src-tauri/src/lib.rs`)：
  - 在 Windows 平台下於 WebView 啟動前自動配置 `WEBVIEW2_USER_DATA_FOLDER`。
  - 免安裝可攜模式（如 `rfm.exe` 放於可寫目錄）自動導向至執行檔同層之 `data/webview`，徹底與系統 `%LOCALAPPDATA%\...\EBWebView` 隔離，杜絕多個安裝版本或開發環境共用同一個 WebView2 本地快取與資料庫。
  - 系統唯讀目錄（如安裝於 Program Files）自動依據目錄路徑 Hash 在 AppData 中獨立存放，保障安裝版與各實例彼此完全解耦。
- **純淨出廠重置與狀態管理架構優化 (Pure Factory Defaults & Single Source of Truth)** (`src/store/useAppStore.ts` & `src/App.tsx` & `src/components/SettingsModal.tsx`)：
  - **確立 `settings.json` 為唯一真實來源**：移除 Zustand `persist` 對瀏覽器 `localStorage` 的濫用與隱式讀寫，徹底斬斷在無 `settings.json` 時自動從 `localStorage` 還原舊分頁歷史的幽靈傳播鏈。
  - **出廠狀態防禦 (`resetToFactoryDefaults`)**：當無 `settings.json`（全新環境或刪除重設）時，嚴格執行出廠重置，分頁歷史強制只有 1 筆當前目錄，並主動清理殘留之 `localStorage`，確保新生成的 `settings.json` 純淨出廠。
  - **設定檔缺少 `panes` 健全保護**：若載入的 JSON 缺乏分頁設定，自動回退至純淨出廠分頁，拒絕繼承過往記憶體髒資料。
  - **設定面板全面恢復出廠設定**：在設定視窗底部提供「確定重設」按鈕，一鍵將所有偏好設定與分頁歷史徹底恢復為出廠預設值並即時寫入磁碟。
- **Rust 後端啟動健全保護** (`src-tauri/src/lib.rs`)：
  - 修正 `ensure_default_config_and_logs` 在初次執行時搶先建立無 `panes` 殘缺設定檔的問題，改由前端出廠狀態完整生成標準 `settings.json`。

### Added
- **分頁導航歷史上限保護與一鍵清除功能 (Tab Navigation History Capping & Purge)** (`src/store/useAppStore.ts` & `src/components/SettingsModal.tsx` & `src/components/TabBar.tsx`)：
  - **50 筆上限保護**：定義 `MAX_TAB_HISTORY = 50`，在目錄切換時自動修剪過期歷史，杜絕 `history` 陣列無上限累積導致 `settings.json` 膨脹至數百行。
  - **設定檔匯入/還原自動淨化**：在 `importConfigJson` 與 Zustand `merge` 中自動過濾修剪過長歷史，防範舊版資料庫殘留。
  - **清除歷史按鈕**：於「設定 -> 設定檔匯出/匯入」新增「清除所有分頁歷史紀錄」按鈕，並於分頁右鍵選單新增「清除此分頁歷史」，點擊後立即同步刷新磁碟 `settings.json`。
- **本地一鍵打包與部署腳本 (`scripts/build-local.ps1` & `scripts/build-local.sh` & `npm run build:local`)**：
  - 支援自動編譯可攜式單一執行檔主體並輸出為單一 `rfm.exe`（Linux/macOS 為 `rfm`）及打包所有獨立外掛。
  - 自動識別 `$env:RFM_HOME`（若未設定則自動預設為 `$HOME\RFM`），將單一主體執行檔 (`rfm.exe`) 與解壓後的外掛即時同步部署至目標工具目錄（`plugins/`），開箱即用且自動清理舊版多餘產物。
  - 支援 `-Destination`（自訂目標路徑）、`-SkipBuild`（僅更新部署外掛）、`-SkipPlugins` 與 `-Clean` 參數。

### Fixed
- **修復 PDF 預覽因缺少 CSP `frame-src` 導致「此內容已被封鎖」問題** (`src-tauri/tauri.conf.json` & `plugins/pdf/PdfPreviewComponent.tsx`)：
  - 在 `tauri.conf.json` 的 CSP 規則中補足 `frame-src` 與 `object-src`（允許 `asset:`、`http://asset.localhost`、`blob:` 與 `data:`），消除 WebView2 / Chromium 對內嵌框架載入 PDF 的安全阻斷。
  - 擴充 `assetProtocol.scope` 加入 Windows 磁碟代號模式（`"?:/**"`、`"?:\\**"` 等），解除跨磁碟檔案讀取限制。
  - 在 `PdfPreviewComponent` 中升級採用雙重載入機制：優先透過 `fetch(assetUrl)` 轉換為標準 `blob:` URL 提供最順暢相容的 WebView PDF 瀏覽，並提供載入動畫狀態反饋。

## [0.3.0] - 2026-11-27

### Added
- **全新 PDF 文件獨立預覽外掛 (`rfm.preview.pdf`)** (`plugins/pdf/` & `src/plugins/builtin/index.ts`)：
  - 支援 PDF 文件即時檢視與高畫質向量渲染。
  - 控制工具列提供 Fit 自適應尺寸、放大/縮小、順時針 90° 旋轉切換、複製完整路徑與一鍵以作業系統預設 PDF 閱讀器開啟。
- **微核心宿主與動態外掛載入引擎 (Plugin Host & Dynamic Loader)** (`src-tauri/src/plugins_ops.rs` & `src/plugins/loader.ts` & `src/plugins/hostSdk.ts`)：
  - **外掛宣告規格 (`plugin.json`)**：定義標準外掛描述協定，支援外掛識別碼、版本、支援副檔名清單與進入點配置。
  - **外掛宿主 SDK (`window.RFM`)**：向外掛提供共用之 React、ReactDOM、Tauri API 與格式化工具，徹底根除雙重 React 實例與 Hook 崩潰。
  - **應用程式內建安裝與管理 UI**：設定視窗新增「安裝外掛 (.rfmp)」、「開啟外掛目錄」與「解除安裝」按鈕，支援系統檔案對話框選取外掛即時熱載入。
  - **後端安全解壓與驗證**：實作 `cmd_install_plugin_package`、`cmd_list_installed_plugins`、`cmd_uninstall_plugin`，具備 Zip Slip 攻擊防護與安全 ID 驗證。
- **獨立外掛一鍵打包腳本** (`scripts/build-plugins.ps1` & `scripts/build-plugins.sh` & `npm run package:plugins`)：
  - 支援將 `plugins/` 目錄下的各個外掛一鍵自動打包為標準 `.rfmp` 發行套件包。

### Refactored
- **拆分並模組化所有內建預覽外掛** (`plugins/image/`, `plugins/media/`, `plugins/markdown/`)：
  - 將既有的圖片、多媒體影音與 Markdown 預覽器徹底拆分至獨立外掛目錄，各具獨立之 `plugin.json`，實現 Monorepo 集中管理源碼、但產物徹底獨立之微核心架構。

## [0.2.1] - 2026-11-26

### Added
- **作業系統級系統剪貼簿雙向互通 (System Native Clipboard Integration)** (`src-tauri/src/clipboard_ops.rs` & `src/api.ts` & `src/App.tsx`)：
  - **檔案總管複製 ➔ 本管理器貼上**：從外部 Windows 檔案總管、macOS Finder、Linux Nautilus 複製或剪下實體檔案，切換至本管理器按 `Ctrl+V` 可直接解析作業系統剪貼簿（Windows `CF_HDROP`、`Preferred DropEffect`）並加入傳輸佇列執行。
  - **本管理器複製 ➔ 檔案總管貼上**：在列表按 `Ctrl+C` 複製或 `Ctrl+X` 剪下，自動封裝 `DROPFILES` 結構寫入全域系統剪貼簿，可於外部作業系統程式中無縫貼上。
  - **即時剪貼簿狀態感知**：當視窗重新聚焦（`focus`）或觸發右鍵選單時自動同步系統剪貼簿狀態，確保工具列與選單上的「貼上」按鈕即時啟用。
- **作業系統級雙向拖曳功能 (System Native Drag & Drop)** (`tauri-plugin-drag` & `src/components/FilePane.tsx` & `src/App.tsx`)：
  - **原生檔案拖出至外部應用程式 (Native Drag Out)**：整合作業系統底層拖曳協定，支援直接將音樂、影片或各類檔案由本管理器**拖曳至外部播放器（如 VLC、PotPlayer、Spotify）、瀏覽器或各類修圖軟體**，由外部程式直接解析並開啟播放。
  - **外部檔案拖入應用程式 (Native Drag In)**：啟用 Tauri 2 原生 `dragDropEnabled` 與 `onDragDropEvent`，支援將外部視窗或桌面之實體檔案拖入特定子資料夾、分頁標籤、側邊欄書籤/磁碟區或目前列表面板，跨 Windows、Linux、macOS 全平台相容。

### Fixed
- **修復檔案向外拖拉至 Windows 檔案總管複製失效問題** (`src/components/FilePane.tsx` & `src/api.ts`)：
  - 在 `onDragStart` 調用 `e.preventDefault()` 阻止瀏覽器預設 HTML5 拖拉行為，杜絕 Chromium 內部文字拖拉搶佔滑鼠捕獲，由作業系統原生 OLE `DoDragDrop` 管線全權接管。
  - 靜態引入 `startDrag` 消除動態模組載入之微任務延遲，並將傳入之檔案路徑自動轉換為標準 Windows 原生反斜線格式（`D:\...`）。
  - 在 `App.tsx` 補強父目錄比對防呆，避免在相同目錄內意外拖放造成重複自拷貝。
- **建置發布指令碼防呆與磁碟前置健康檢查** (`scripts/build-release.ps1`)：
  - 補足相依套件完整性檢驗，若缺漏 `@crabnebula/tauri-plugin-drag` 自動觸發離線優先的 `npm install`。
  - 加入磁碟空間前置健康檢查與建置診斷資訊輸出。

## [0.2.0] - 2026-11-25

### Added
- **微核心外掛預覽架構 (Micro-kernel Plugin Architecture)** (`src/plugins/`)：
  - 設計高內聚、鬆耦合之外掛擴充登錄系統 (`PluginRegistry`)，支援自訂多媒體與特殊檔案格式預覽器擴充。
  - 實作「外掛功能管理」設定介面，提供熱插拔啟用/停用各預覽器外掛。
- **豐富多媒體與程式碼預覽器 (Built-in Preview Plugins)**：
  - **圖片與向量圖預覽器 (`ImagePreviewPlugin`)**：支援 PNG, JPG, WebP, GIF, SVG, BMP 縮放檢視 (Fit / Zoom In / Zoom Out) 與原始解析度資訊。
  - **音訊與影片原生播放器 (`MediaPreviewPlugin`)**：支援 MP4, WebM, MP3, WAV, OGG 等媒體原生播放，並提供非原生或特殊編碼之容錯提示與一鍵外部預設程式開啟。
  - **Markdown 文件美化渲染器 (`MarkdownPreviewPlugin`)**：支援標題階層、程式碼區塊、核取清單與行數/字數統計。
  - **程式碼語法高亮檢視器 (`CodePreviewPlugin`)**：支援行號標註、一鍵複製程式碼與大檔案分段讀取。
- **高效能大檔案分段載入與串流預覽機制**：
  - 後端新增 `cmd_read_file_chunk` 指令，支援按指定 offset 與長度讀取二進位資料。
  - 預覽設定提供自訂預覽檔案大小上限（預設調整為 5MB），並支援超過上限時「分段載入更多 (Load more chunk)」功能。

### Fixed
- **修復 Tauri 2.x 下 Asset Protocol 預覽圖片與影音 403 Forbidden 失敗問題**：
  - 於 `tauri.conf.json` 配置 `app.security.assetProtocol.enable = true` 與萬用 scope，允許安全存取本機多媒體資源。
  - 調整 CSP 支援 `asset: http://asset.localhost https://asset.localhost` 圖片與媒體來源。
  - 圖片與影音播放器新增 `onError` 容錯防護卡片，遇特殊編碼或無法播放時引導使用者一鍵以系統預設應用程式開啟。

## [0.1.4] - 2026-11-24

### Added
- **macOS 權限解除輔助腳本 (macOS Postinstall Helper)** (`scripts/macos-postinstall.sh`)：
  - 提供一鍵解除 macOS Gatekeeper 隔離屬性 (`xattr -cr`) 輔助腳本，解決未簽署應用程式安裝後無法直接執行的問題。
  - 支援預設 `/Applications/Rust File Manager.app` 與自訂目標路徑參數。
- **鍵盤游標移動導覽與連續選取 (Keyboard Arrow Navigation)** (`src/utils/keyboardNavigation.ts` & `src/components/FilePane.tsx`)：
  - 支援按鍵盤 `ArrowUp` 與 `ArrowDown` 於檔案清單中移動焦點游標，並自動捲動目標項目至可視區域。
  - 支援 `Shift + ArrowUp / ArrowDown` 保持錨點連續擴展或縮減選取範圍。
  - 支援網格檢視模式（Grid View）跨欄上下列跳轉與左右項移動。
  - 支援 `Home`、`End`、`PageUp`、`PageDown` 快速移動。
  - 輸入框（路徑列、搜尋過濾框、重新命名輸入）與對話視窗防誤觸隔離。
- **檔案與目錄詳細屬性視窗 (Properties / Details Dialog)** (`src/components/DetailsModal.tsx`)：
  - 右鍵選單全面新增「詳細資訊 (屬性)」項目，完全相容 Windows 檔案總管與標準系統檔案管理器操作習慣。
  - 支援單選檔案、單選資料夾、多選檔案/目錄群組，以及空白處（目前目錄）之詳細內容屬性檢視。
  - **一般屬性資訊**：完整展示檔名、類型描述（自動依副檔名解析）、所在目錄與完整路徑（提供一鍵複製）、捷徑目標路徑（Symlink Target）、格式化大小與精確位元組數。
  - **目錄與多項目遞迴大小統計**：非阻塞背景計算目錄與多選項目所包含之檔案總數、資料夾總數與整體位元組大小。
  - **時間戳記與屬性標籤**：完整呈現建立時間、修改時間與存取時間；清晰標示唯讀 (Read-only)、隱藏 (Hidden) 與符號連結狀態。
  - **完整性雜湊校驗分頁**：針對單一檔案提供 MD5、SHA-256、CRC32 雜湊碼一鍵計算與個別複製。
  - **標準快捷鍵與捷徑**：支援 Windows 標準快速鍵 `Alt+Enter` 開啟詳細資訊視窗、`Esc` 關閉視窗，底部提供「在檔案總管顯示」、「開啟終端機」與「以預設程式開啟」快捷工具列。

### Fixed
- **修復鍵盤上下方向鍵未移動選取項目而僅像滑鼠滾輪滾動容器的問題** (`src/components/FilePane.tsx`)：
  - 攔截瀏覽器容器預設捲動行為（`e.preventDefault()`），將方向鍵操作綁定至檔案清單游標移動與選取更新，確保方向鍵聚焦並跟隨檔案游標。
- **修復右鍵選單點擊詳細資訊無反應問題** (`src/App.tsx`)：
  - 修正右鍵功能表動作分派比對遺漏 UI 顯示文字（`詳細資訊 (屬性)`、`目前目錄詳細資訊`、`詳細資訊 (N 個項目)`），導致點擊後未能觸發彈窗的缺陷。
  - 後端 `get_item_detailed_info` 補強根目錄（如 `C:/`）與家目錄符號（`~`）之安全路徑解析與空檔名回退。

---

## [0.1.3] - 2026-11-22

### Added
- **打字自動跳轉 (Type-to-Select / Quick Jump)**：
  - 支援前綴鍵盤輸入即時跳轉並選取相符檔案，自動捲動至視窗中央。
  - 支援單字母重複輸入循環跳轉（例如連續按 `p` 切換不同項目）。
  - 右下角極簡半透明提示徽章，支援 1 秒自動淡出。
  - 支援 `Escape` 鍵、點擊提示徽章、點擊 `✕` 按鈕、點擊檔案列表或切換分頁多重途徑即時清除。
  - 輸入框防衝突機制（搜尋框、路徑列、重新命名輸入時自動停用）。
- **滑鼠框選多檔案 (Marquee / Rubber-band Selection)**：
  - 檔案清單空白處、欄位間隙或清單底部按住滑鼠左鍵拖曳拉出半透明藍色框選矩形。
  - 原生標準修飾鍵模式：一般拖曳（替換選取）、按住 `Ctrl` / `Cmd` 拖曳（反轉/追加選取）、按住 `Shift` 拖曳（聯集追加選取）。
  - $O(1)$ 高效幾何相交計算：結合 `@tanstack/react-virtual` 虛擬滾動的高度區間與幾何座標比對，萬筆檔案極速判定。
  - 邊界自動平滑捲動：游標接近頂部或底部邊界（$\le 30\text{px}$）時自動平滑向上/向下捲動。
- **Changelog 維護機制**：正式新增標準 `CHANGELOG.md` 紀錄歷代版本演進。

### Fixed
- **全域停用 WebView 預設網頁右鍵選單與熱鍵**：
  - 全面阻擋瀏覽器預設右鍵選單（重新整理、另存新檔、列印、檢查），僅保留自訂檔案與分頁功能表。
  - 攔截瀏覽器原生網頁快捷鍵（`Ctrl+P`、`Ctrl+S`、`Ctrl+R`），防止非預期行為干擾桌面操作體驗。
- **打字跳轉提示框狀態清理**：重構快取緩衝區至 `useRef`，解決 React 渲染週期導致計時器異常被終止而無法自動清除的問題。

---

## [0.1.2] - 2026-11-19

### Changed
- **統一設定檔匯出/匯入行為**：
  - 改用作業系統原生檔案對話框（另存新檔 / 開啟檔案），使用者可自由指定存檔目錄與檔案名稱。
  - 匯出成功後明確提示完整檔案存放路徑，提升操作透明度與體驗一致性。
  - 設定頁面簡化，保留設定檔路徑檢視與「在檔案總管開啟」捷徑。

---

## [0.1.1] - 2026-11-19

### Changed
- **介面用詞調整與設定體驗優化**：
  - 頂部導覽列「設定與快捷鍵」文字簡化為「設定」。
  - 傳輸佇列懸浮小視窗改善，完成所有傳輸任務後延遲 3 秒自動隱藏收合。

---

## [0.1.0] - 2026-11-18

### Added
- **極致效能檔案列表**：
  - Rust + Tauri 2.x 跨平台桌面架構。
  - 前端 `@tanstack/react-virtual` 虛擬滾動，支援十萬級檔案順暢捲動。
  - 後端 `rayon` 平行多執行緒解析目錄與屬性。
  - `lru` 記憶體快取 + `notify` 檔案系統即時監聽（0ms 快取命中）。
- **背景非同步傳輸佇列 (Queue)**：
  - 2MB 分塊串流讀寫，巨型檔案不阻塞主執行緒。
  - 傳輸進度即時回報、傳輸速率 (MB/s) 統計。
  - 同名檔案衝突比對與四種解決策略（覆寫、略過、自動重命名、每次詢問）。
  - 刪除安全防呆確認對話框（支援 `Enter` 確認、`Esc` 取消）。
- **多色彩可鎖定分頁與雙欄模式**：
  - 支援分頁色彩標籤、分頁鎖定防誤關 (`Ctrl+L`)。
  - 雙欄指揮官並排模式 (`F6`) 與跨面板拖放。
- **自訂字體與全域 UI 縮放**：
  - 支援自訂等寬字體與字級調整，同步作用於全域介面。
  - 即時防抖持久化儲存至 `settings.json`。
- **進階批次重新命名工具**：
  - 正則表示式搜尋取代、流水號編碼、動態時間與檔名變數、即時衝突檢查與一鍵復原 (Undo)。
- **安全防護與結構化日誌**：
  - Zip Slip 路徑穿越防護、保留設備名攔截。
  - `logs/rfm.jsonl` 單行 JSON Lines 格式日誌，支援輪替與損毀診斷。
