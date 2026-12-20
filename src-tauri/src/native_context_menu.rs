use crate::archive_preview::parse_virtual_archive_path;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeContextMenuResult {
    pub invoked: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NativeMenuTarget {
    DirectoryBackground(PathBuf),
    Items {
        parent_dir: PathBuf,
        items: Vec<PathBuf>,
    },
}

/// Global re-entrancy guard ensuring only one OS native context menu can be open at a time.
static NATIVE_MENU_OPEN: AtomicBool = AtomicBool::new(false);

struct NativeMenuGuard;

impl NativeMenuGuard {
    fn try_acquire() -> Option<Self> {
        NATIVE_MENU_OPEN
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()
            .map(|_| Self)
    }
}

impl Drop for NativeMenuGuard {
    fn drop(&mut self) {
        NATIVE_MENU_OPEN.store(false, Ordering::SeqCst);
    }
}

/// Returns whether the current OS supports the native context menu integration.
/// - Windows: full Win32 Shell IContextMenu (including third-party shell extensions)
/// - macOS: native AppKit NSMenu (Open With, Quick Look, Get Info, Reveal in Finder)
/// - Linux/other: disabled (hidden in UI)
pub const fn supports_native_context_menu() -> bool {
    cfg!(any(target_os = "windows", target_os = "macos"))
}

/// Validates and normalizes paths for an OS native context menu request.
/// Rejects virtual archive paths (`archive::inner`) and non-existent paths.
pub fn validate_native_menu_request(
    paths: &[String],
    current_dir: &str,
) -> Result<NativeMenuTarget, String> {
    if paths.is_empty() {
        let trimmed = current_dir.trim();
        if trimmed.is_empty() {
            return Err("Current directory path is empty".to_string());
        }
        if parse_virtual_archive_path(trimmed).is_some() {
            return Err("Native context menu is not available inside virtual archives".to_string());
        }
        let dir_path = PathBuf::from(trimmed);
        if !dir_path.is_dir() {
            return Err(format!("Directory does not exist: {}", trimmed));
        }
        return Ok(NativeMenuTarget::DirectoryBackground(dir_path));
    }

    let mut resolved_items: Vec<PathBuf> = Vec::with_capacity(paths.len());
    let mut common_parent: Option<PathBuf> = None;

    for raw in paths {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err("Item path cannot be empty".to_string());
        }
        if parse_virtual_archive_path(trimmed).is_some() {
            return Err("Native context menu is not available for virtual archive entries".to_string());
        }
        let path = PathBuf::from(trimmed);
        if !path.exists() {
            return Err(format!("Path does not exist: {}", trimmed));
        }

        let parent = path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .map(Path::to_path_buf)
            .ok_or_else(|| format!("Cannot open native shell menu for root path: {}", trimmed))?;

        match &common_parent {
            None => common_parent = Some(parent),
            Some(existing) if existing != &parent => {
                return Err(
                    "All selected items must belong to the same parent directory".to_string(),
                );
            }
            Some(_) => {}
        }

        resolved_items.push(path);
    }

    Ok(NativeMenuTarget::Items {
        parent_dir: common_parent.expect("paths is non-empty"),
        items: resolved_items,
    })
}

/// Shows the OS native context menu at the current cursor position.
pub fn show_native_context_menu(
    window: &tauri::WebviewWindow,
    paths: &[String],
    current_dir: &str,
) -> Result<NativeContextMenuResult, String> {
    if !supports_native_context_menu() {
        return Err("Native context menu is not supported on this platform".to_string());
    }

    let target = validate_native_menu_request(paths, current_dir)?;

    let _guard = match NativeMenuGuard::try_acquire() {
        Some(g) => g,
        None => return Ok(NativeContextMenuResult { invoked: false }),
    };

    platform::show_menu(window, target)
}

/// Handles Tauri native menu click events (used by macOS AppKit NSMenu backend).
#[cfg(target_os = "macos")]
pub fn handle_tauri_menu_event(menu_id: &str) {
    platform::handle_menu_event(menu_id);
}

#[cfg(not(target_os = "macos"))]
pub fn handle_tauri_menu_event(_menu_id: &str) {}

// ============================================================================
// Windows Implementation: Win32 Shell IContextMenu / IContextMenu2 / IContextMenu3
// ============================================================================
#[cfg(target_os = "windows")]
mod platform {
    use super::{NativeContextMenuResult, NativeMenuTarget};
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use windows::core::{w, Interface, PCSTR, PCWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
    use windows::Win32::System::Com::{
        CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{
        IContextMenu, IContextMenu2, IContextMenu3, IShellFolder, ILFindLastID, SHBindToObject,
        SHParseDisplayName, CMF_EXPLORE, CMF_EXTENDEDVERBS, CMF_NORMAL, CMIC_MASK_PTINVOKE,
        CMINVOKECOMMANDINFO, CMINVOKECOMMANDINFOEX, SEE_MASK_ASYNCOK, SEE_MASK_UNICODE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DestroyWindow,
        GetCursorPos, GetWindowLongPtrW, PostMessageW, RegisterClassW, SetForegroundWindow,
        SetWindowLongPtrW, TrackPopupMenuEx, GWLP_USERDATA, HMENU, SW_SHOWNORMAL, TPM_LEFTALIGN,
        TPM_RETURNCMD, TPM_RIGHTBUTTON, WINDOW_EX_STYLE, WM_DRAWITEM, WM_INITMENUPOPUP,
        WM_MEASUREITEM, WM_MENUCHAR, WM_NULL, WNDCLASSW, WS_POPUP,
    };

    const CMD_ID_FIRST: u32 = 1;
    const CMD_ID_LAST: u32 = 0x7FFF;
    const HELPER_CLASS_NAME: PCWSTR = w!("RFM_NativeContextMenuHost");

    struct CoUninitGuard(bool);
    impl Drop for CoUninitGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    struct PidlGuard(*mut ITEMIDLIST);
    impl Drop for PidlGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { CoTaskMemFree(Some(self.0.cast())) };
            }
        }
    }

    struct HmenuGuard(HMENU);
    impl Drop for HmenuGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                let _ = unsafe { DestroyMenu(self.0) };
            }
        }
    }

    struct HwndGuard(HWND);
    impl Drop for HwndGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                let _ = unsafe { DestroyWindow(self.0) };
            }
        }
    }

    struct ActiveMenuHandlers {
        cm2: Option<IContextMenu2>,
        cm3: Option<IContextMenu3>,
    }

    fn to_wide_null(path: &Path) -> Vec<u16> {
        // Normalize forward slashes to backslashes for Win32 Shell APIs
        let normalized = path.to_string_lossy().replace('/', "\\");
        OsStr::new(&normalized)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn parse_pidl(path: &Path) -> Result<PidlGuard, String> {
        let wide = to_wide_null(path);
        let mut pidl: *mut ITEMIDLIST = std::ptr::null_mut();
        unsafe { SHParseDisplayName(PCWSTR(wide.as_ptr()), None, &mut pidl, 0, None) }
            .map_err(|e| format!("SHParseDisplayName failed for {:?}: {}", path, e))?;
        if pidl.is_null() {
            return Err(format!("SHParseDisplayName returned null PIDL for {:?}", path));
        }
        Ok(PidlGuard(pidl))
    }

    unsafe extern "system" fn helper_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const ActiveMenuHandlers;
        if !ptr.is_null() {
            let handlers = &*ptr;
            if matches!(
                msg,
                WM_INITMENUPOPUP | WM_DRAWITEM | WM_MEASUREITEM | WM_MENUCHAR
            ) {
                if let Some(ref cm3) = handlers.cm3 {
                    let mut result = LRESULT(0);
                    if cm3
                        .HandleMenuMsg2(msg, wparam, lparam, Some(&mut result))
                        .is_ok()
                    {
                        return result;
                    }
                } else if let Some(ref cm2) = handlers.cm2 {
                    if cm2.HandleMenuMsg(msg, wparam, lparam).is_ok() {
                        return LRESULT(0);
                    }
                }
            }
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    fn create_helper_window(pt: POINT) -> Result<HwndGuard, String> {
        unsafe {
            let hinstance = GetModuleHandleW(None)
                .map_err(|e| format!("GetModuleHandleW failed: {}", e))?;

            let wc = WNDCLASSW {
                lpfnWndProc: Some(helper_wnd_proc),
                hInstance: hinstance.into(),
                lpszClassName: HELPER_CLASS_NAME,
                ..Default::default()
            };
            // RegisterClassW returns 0 if already registered; safe to ignore duplicate registration.
            let _ = RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                HELPER_CLASS_NAME,
                w!(""),
                WS_POPUP,
                pt.x,
                pt.y,
                0,
                0,
                None,
                None,
                hinstance,
                None,
            )
            .map_err(|e| format!("CreateWindowExW failed: {}", e))?;

            Ok(HwndGuard(hwnd))
        }
    }

    pub fn show_menu(
        _window: &tauri::WebviewWindow,
        target: NativeMenuTarget,
    ) -> Result<NativeContextMenuResult, String> {
        // Run on a dedicated STA thread so COM apartment & modal TrackPopupMenuEx never
        // interfere with WebView2 or Tokio worker threads.
        let handle = std::thread::Builder::new()
            .name("rfm-win-shell-menu".to_string())
            .spawn(move || show_menu_on_sta_thread(target))
            .map_err(|e| format!("Failed to spawn native menu thread: {}", e))?;

        handle
            .join()
            .map_err(|_| "Native context menu thread panicked".to_string())?
    }

    fn show_menu_on_sta_thread(
        target: NativeMenuTarget,
    ) -> Result<NativeContextMenuResult, String> {
        let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
        let _co_guard = CoUninitGuard(hr.is_ok());

        let mut pt = POINT::default();
        unsafe { GetCursorPos(&mut pt) }.map_err(|e| format!("GetCursorPos failed: {}", e))?;

        let hwnd_guard = create_helper_window(pt)?;
        let hwnd = hwnd_guard.0;

        let (context_menu, working_dir): (IContextMenu, PathBuf) = match target {
            NativeMenuTarget::DirectoryBackground(dir_path) => {
                let dir_pidl = parse_pidl(&dir_path)?;
                let folder: IShellFolder =
                    unsafe { SHBindToObject(None, dir_pidl.0, None) }
                        .map_err(|e| format!("SHBindToObject failed: {}", e))?;
                let cm: IContextMenu = unsafe { folder.CreateViewObject(hwnd) }
                    .map_err(|e| format!("CreateViewObject(IContextMenu) failed: {}", e))?;
                (cm, dir_path)
            }
            NativeMenuTarget::Items { parent_dir, items } => {
                let parent_pidl = parse_pidl(&parent_dir)?;
                let parent_folder: IShellFolder =
                    unsafe { SHBindToObject(None, parent_pidl.0, None) }
                        .map_err(|e| format!("SHBindToObject(parent) failed: {}", e))?;

                let mut owned_pidls: Vec<PidlGuard> = Vec::with_capacity(items.len());
                let mut child_ptrs: Vec<*const ITEMIDLIST> = Vec::with_capacity(items.len());
                for item in &items {
                    let full_pidl = parse_pidl(item)?;
                    let child = unsafe { ILFindLastID(full_pidl.0) };
                    if child.is_null() {
                        return Err(format!("ILFindLastID failed for {:?}", item));
                    }
                    child_ptrs.push(child as *const ITEMIDLIST);
                    owned_pidls.push(full_pidl);
                }

                let cm: IContextMenu = unsafe {
                    parent_folder.GetUIObjectOf(hwnd, &child_ptrs, None)
                }
                .map_err(|e| format!("GetUIObjectOf(IContextMenu) failed: {}", e))?;
                drop(owned_pidls);
                (cm, parent_dir)
            }
        };

        let handlers = ActiveMenuHandlers {
            cm2: context_menu.cast::<IContextMenu2>().ok(),
            cm3: context_menu.cast::<IContextMenu3>().ok(),
        };

        let hmenu_guard = HmenuGuard(
            unsafe { CreatePopupMenu() }.map_err(|e| format!("CreatePopupMenu failed: {}", e))?,
        );
        let hmenu = hmenu_guard.0;

        unsafe {
            SetWindowLongPtrW(
                hwnd,
                GWLP_USERDATA,
                (&handlers as *const ActiveMenuHandlers) as isize,
            );
        }

        let query_hr = unsafe {
            context_menu.QueryContextMenu(
                hmenu,
                0,
                CMD_ID_FIRST,
                CMD_ID_LAST,
                CMF_NORMAL | CMF_EXPLORE | CMF_EXTENDEDVERBS,
            )
        };
        if query_hr.is_err() {
            unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0) };
            return Err(format!("QueryContextMenu failed: {:?}", query_hr));
        }

        let _ = unsafe { SetForegroundWindow(hwnd) };
        let selected_raw = unsafe {
            TrackPopupMenuEx(
                hmenu,
                (TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_LEFTALIGN).0,
                pt.x,
                pt.y,
                hwnd,
                None,
            )
        };
        let _ = unsafe { PostMessageW(hwnd, WM_NULL, WPARAM(0), LPARAM(0)) };
        unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0) };

        let selected_cmd = selected_raw.0 as u32;
        if selected_cmd < CMD_ID_FIRST {
            return Ok(NativeContextMenuResult { invoked: false });
        }

        let cmd_offset = (selected_cmd - CMD_ID_FIRST) as usize;
        let dir_wide = to_wide_null(&working_dir);
        let dir_ansi = working_dir
            .to_string_lossy()
            .replace('/', "\\")
            .into_bytes();
        let mut dir_ansi_nul = dir_ansi;
        dir_ansi_nul.push(0);

        let cmi = CMINVOKECOMMANDINFOEX {
            cbSize: std::mem::size_of::<CMINVOKECOMMANDINFOEX>() as u32,
            fMask: SEE_MASK_UNICODE | CMIC_MASK_PTINVOKE | SEE_MASK_ASYNCOK,
            hwnd,
            lpVerb: PCSTR(cmd_offset as *const u8),
            lpVerbW: PCWSTR(cmd_offset as *const u16),
            lpDirectory: PCSTR(dir_ansi_nul.as_ptr()),
            lpDirectoryW: PCWSTR(dir_wide.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ptInvoke: pt,
            ..Default::default()
        };

        unsafe {
            context_menu
                .InvokeCommand(&cmi as *const CMINVOKECOMMANDINFOEX as *const CMINVOKECOMMANDINFO)
        }
        .map_err(|e| format!("InvokeCommand failed: {}", e))?;

        Ok(NativeContextMenuResult { invoked: true })
    }
}

// ============================================================================
// macOS Implementation: Native AppKit NSMenu via Tauri MenuBuilder
// ============================================================================
#[cfg(target_os = "macos")]
mod platform {
    use super::{NativeContextMenuResult, NativeMenuTarget};
    use parking_lot::Mutex;
    use std::collections::HashMap;
    use std::path::PathBuf;
    use std::process::Command;
    use std::sync::OnceLock;
    use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
    use tauri::Manager;

    enum MacMenuAction {
        OpenWithApp { app_path: String, targets: Vec<PathBuf> },
        OpenDefault { targets: Vec<PathBuf> },
        QuickLook { targets: Vec<PathBuf> },
        GetInfo { target: PathBuf },
        RevealInFinder { targets: Vec<PathBuf> },
    }

    struct MacMenuSession {
        actions: HashMap<String, MacMenuAction>,
        invoked: bool,
    }

    static SESSION: OnceLock<Mutex<MacMenuSession>> = OnceLock::new();

    fn session() -> &'static Mutex<MacMenuSession> {
        SESSION.get_or_init(|| {
            Mutex::new(MacMenuSession {
                actions: HashMap::new(),
                invoked: false,
            })
        })
    }

    /// Queries macOS LaunchServices (`lsregister` / `mdfind` fallback) or common app bundles
    /// for applications capable of opening the given file.
    fn discover_open_with_apps(target: &PathBuf) -> Vec<(String, String)> {
        let mut apps: Vec<(String, String)> = Vec::new();
        // Use macOS `osascript` / JXA ObjC bridge to query NSWorkspace.urlsForApplicationsToOpenURL
        // without needing extra Objective-C crates.
        let jxa = r#"
ObjC.import('AppKit');
ObjC.import('Foundation');
function run(argv) {
  var path = argv[0];
  var url = $.NSURL.fileURLWithPath(path);
  var ws = $.NSWorkspace.sharedWorkspace;
  var urls = ws.URLsForApplicationsToOpenURL(url);
  var out = [];
  if (urls) {
    var count = urls.count;
    for (var i = 0; i < count && i < 12; i++) {
      var appUrl = urls.objectAtIndex(i);
      var appPath = ObjC.unwrap(appUrl.path);
      if (appPath) {
        var name = appPath.split('/').pop().replace(/\.app$/i, '');
        out.push(name + '\t' + appPath);
      }
    }
  }
  return out.join('\n');
}
"#;
        if let Ok(output) = Command::new("osascript")
            .args(["-l", "JavaScript", "-e", jxa, "--"])
            .arg(target)
            .output()
        {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                for line in stdout.lines() {
                    if let Some((name, path)) = line.split_once('\t') {
                        if !name.is_empty() && !path.is_empty() {
                            apps.push((name.to_string(), path.to_string()));
                        }
                    }
                }
            }
        }
        apps
    }

    pub fn handle_menu_event(menu_id: &str) {
        let action = {
            let mut guard = session().lock();
            if let Some(act) = guard.actions.remove(menu_id) {
                guard.invoked = true;
                Some(act)
            } else {
                None
            }
        };

        let Some(action) = action else {
            return;
        };

        match action {
            MacMenuAction::OpenWithApp { app_path, targets } => {
                let mut cmd = Command::new("open");
                cmd.arg("-a").arg(&app_path);
                for t in &targets {
                    cmd.arg(t);
                }
                let _ = cmd.spawn();
            }
            MacMenuAction::OpenDefault { targets } => {
                for t in &targets {
                    let _ = Command::new("open").arg(t).spawn();
                }
            }
            MacMenuAction::QuickLook { targets } => {
                let mut cmd = Command::new("qlmanage");
                cmd.arg("-p");
                for t in &targets {
                    cmd.arg(t);
                }
                let _ = cmd.spawn();
            }
            MacMenuAction::GetInfo { target } => {
                let script = r#"on run argv
set targetPath to POSIX file (item 1 of argv)
tell application "Finder"
  activate
  open information window of targetPath
end tell
end run"#;
                let _ = Command::new("osascript")
                    .args(["-e", script, "--"])
                    .arg(&target)
                    .spawn();
            }
            MacMenuAction::RevealInFinder { targets } => {
                let mut cmd = Command::new("open");
                cmd.arg("-R");
                for t in &targets {
                    cmd.arg(t);
                }
                let _ = cmd.spawn();
            }
        }
    }

    pub fn show_menu(
        window: &tauri::WebviewWindow,
        target: NativeMenuTarget,
    ) -> Result<NativeContextMenuResult, String> {
        let app = window.app_handle();
        let mut actions: HashMap<String, MacMenuAction> = HashMap::new();
        let prefix = format!("rfm_native_{}", uuid::Uuid::new_v4().simple());

        let mut builder = MenuBuilder::new(app);

        match target {
            NativeMenuTarget::DirectoryBackground(dir_path) => {
                let reveal_id = format!("{}_reveal", prefix);
                let info_id = format!("{}_info", prefix);

                actions.insert(
                    reveal_id.clone(),
                    MacMenuAction::RevealInFinder {
                        targets: vec![dir_path.clone()],
                    },
                );
                actions.insert(
                    info_id.clone(),
                    MacMenuAction::GetInfo { target: dir_path },
                );

                let reveal_item = MenuItemBuilder::with_id(reveal_id, "Reveal in Finder")
                    .build(app)
                    .map_err(|e| e.to_string())?;
                let info_item = MenuItemBuilder::with_id(info_id, "Get Info")
                    .build(app)
                    .map_err(|e| e.to_string())?;

                builder = builder.item(&reveal_item).item(&info_item);
            }
            NativeMenuTarget::Items { items, .. } => {
                let primary = items[0].clone();
                let open_default_id = format!("{}_open_default", prefix);
                actions.insert(
                    open_default_id.clone(),
                    MacMenuAction::OpenDefault {
                        targets: items.clone(),
                    },
                );
                let open_default_item = MenuItemBuilder::with_id(open_default_id, "Open")
                    .build(app)
                    .map_err(|e| e.to_string())?;
                builder = builder.item(&open_default_item);

                if !primary.is_dir() {
                    let apps = discover_open_with_apps(&primary);
                    if !apps.is_empty() {
                        let mut sub = SubmenuBuilder::new(app, "Open With");
                        for (idx, (name, app_path)) in apps.into_iter().enumerate() {
                            let app_id = format!("{}_app_{}", prefix, idx);
                            actions.insert(
                                app_id.clone(),
                                MacMenuAction::OpenWithApp {
                                    app_path,
                                    targets: items.clone(),
                                },
                            );
                            let item = MenuItemBuilder::with_id(app_id, name)
                                .build(app)
                                .map_err(|e| e.to_string())?;
                            sub = sub.item(&item);
                        }
                        let submenu = sub.build().map_err(|e| e.to_string())?;
                        builder = builder.item(&submenu);
                    }
                }

                let quicklook_id = format!("{}_quicklook", prefix);
                let info_id = format!("{}_info", prefix);
                let reveal_id = format!("{}_reveal", prefix);

                actions.insert(
                    quicklook_id.clone(),
                    MacMenuAction::QuickLook {
                        targets: items.clone(),
                    },
                );
                actions.insert(
                    info_id.clone(),
                    MacMenuAction::GetInfo { target: primary },
                );
                actions.insert(
                    reveal_id.clone(),
                    MacMenuAction::RevealInFinder { targets: items },
                );

                let ql_item = MenuItemBuilder::with_id(quicklook_id, "Quick Look")
                    .build(app)
                    .map_err(|e| e.to_string())?;
                let info_item = MenuItemBuilder::with_id(info_id, "Get Info")
                    .build(app)
                    .map_err(|e| e.to_string())?;
                let reveal_item = MenuItemBuilder::with_id(reveal_id, "Reveal in Finder")
                    .build(app)
                    .map_err(|e| e.to_string())?;

                builder = builder
                    .separator()
                    .item(&ql_item)
                    .item(&info_item)
                    .separator()
                    .item(&reveal_item);
            }
        }

        let menu = builder.build().map_err(|e| e.to_string())?;

        {
            let mut guard = session().lock();
            guard.actions = actions;
            guard.invoked = false;
        }

        window.popup_menu(&menu).map_err(|e| e.to_string())?;

        let invoked = {
            let mut guard = session().lock();
            guard.actions.clear();
            guard.invoked
        };

        Ok(NativeContextMenuResult { invoked })
    }
}

// ============================================================================
// Linux / Other Platforms Fallback
// ============================================================================
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
mod platform {
    use super::{NativeContextMenuResult, NativeMenuTarget};

    pub fn show_menu(
        _window: &tauri::WebviewWindow,
        _target: NativeMenuTarget,
    ) -> Result<NativeContextMenuResult, String> {
        Err("Native context menu is not supported on this platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_supports_native_context_menu_matches_target_os() {
        #[cfg(any(target_os = "windows", target_os = "macos"))]
        assert!(supports_native_context_menu());
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        assert!(!supports_native_context_menu());
    }

    #[test]
    fn test_validate_directory_background_and_items() {
        let base = std::env::temp_dir().join(format!("rfm_native_menu_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        let file_a = base.join("a.txt");
        let file_b = base.join("b.txt");
        fs::write(&file_a, b"a").unwrap();
        fs::write(&file_b, b"b").unwrap();

        let base_str = base.to_string_lossy().to_string();
        let a_str = file_a.to_string_lossy().to_string();
        let b_str = file_b.to_string_lossy().to_string();

        // Empty selection -> DirectoryBackground
        let bg = validate_native_menu_request(&[], &base_str).unwrap();
        assert_eq!(bg, NativeMenuTarget::DirectoryBackground(base.clone()));

        // Single item -> Items
        let single = validate_native_menu_request(std::slice::from_ref(&a_str), &base_str).unwrap();
        assert_eq!(
            single,
            NativeMenuTarget::Items {
                parent_dir: base.clone(),
                items: vec![file_a.clone()],
            }
        );

        // Multi-select in same parent -> Items
        let multi = validate_native_menu_request(&[a_str, b_str], &base_str).unwrap();
        assert_eq!(
            multi,
            NativeMenuTarget::Items {
                parent_dir: base.clone(),
                items: vec![file_a, file_b],
            }
        );

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_validate_rejects_virtual_archive_paths() {
        let err = validate_native_menu_request(&[], "C:/test/demo.zip::folder/a.txt").unwrap_err();
        assert!(err.contains("virtual archive"), "unexpected err: {}", err);

        let err2 = validate_native_menu_request(
            &["C:/test/demo.zip::folder/a.txt".to_string()],
            "C:/test",
        )
        .unwrap_err();
        assert!(err2.contains("virtual archive"), "unexpected err: {}", err2);
    }

    #[test]
    fn test_validate_rejects_mismatched_parent_dirs() {
        let base = std::env::temp_dir().join(format!("rfm_native_menu_{}", uuid::Uuid::new_v4()));
        let dir1 = base.join("d1");
        let dir2 = base.join("d2");
        fs::create_dir_all(&dir1).unwrap();
        fs::create_dir_all(&dir2).unwrap();
        let f1 = dir1.join("a.txt");
        let f2 = dir2.join("b.txt");
        fs::write(&f1, b"1").unwrap();
        fs::write(&f2, b"2").unwrap();

        let err = validate_native_menu_request(
            &[
                f1.to_string_lossy().to_string(),
                f2.to_string_lossy().to_string(),
            ],
            &base.to_string_lossy(),
        )
        .unwrap_err();
        assert!(err.contains("same parent directory"), "unexpected err: {}", err);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_reentrancy_guard_blocks_concurrent_acquire() {
        let g1 = NativeMenuGuard::try_acquire();
        assert!(g1.is_some());
        let g2 = NativeMenuGuard::try_acquire();
        assert!(g2.is_none());
        drop(g1);
        let g3 = NativeMenuGuard::try_acquire();
        assert!(g3.is_some());
    }
}
