use crate::models::{
    normalize_path_str, DirStats, DirectoryListing, EntryKind, FileChunkData, FileEntry,
    FilePreviewData, ItemDetailedInfo, SpecialLocation, SystemLocations, VolumeInfo,
};
use lru::LruCache;
use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use rayon::prelude::*;
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io::{Read, Seek};
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use sysinfo::Disks;
use tauri::{AppHandle, Emitter};

const CACHE_TTL_MS: u128 = 12_000; // 12 秒智慧快取，搭配檔案變更監聽即時失效
const FS_CHANGE_DEBOUNCE_MS: u64 = 250;
const FS_CHANGE_MAX_WAIT_MS: u64 = 1_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirChangedEvent {
    pub paths: Vec<String>,
}

/// Returns true when a `notify` event represents a real filesystem mutation
/// (ignoring read-only `Access` events that would otherwise cause spurious reloads).
pub fn is_relevant_fs_event(kind: &EventKind) -> bool {
    !matches!(kind, EventKind::Access(_))
}

/// Normalizes a directory path key for watcher tracking & frontend matching.
pub fn normalize_dir_watch_key(path: &Path) -> String {
    let normalized = normalize_path_str(path);
    if normalized.len() <= 1 {
        return normalized;
    }
    // Preserve Windows drive root like "C:/"
    let bytes = normalized.as_bytes();
    if bytes.len() == 3 && bytes[1] == b':' && bytes[2] == b'/' {
        return normalized;
    }
    normalized.trim_end_matches('/').to_string()
}

pub type DirChangeCallback = Arc<dyn Fn(DirChangedEvent) + Send + Sync>;

#[derive(Clone)]
struct CachedDir {
    listing: DirectoryListing,
    cached_at: Instant,
}

pub struct FsCacheState {
    cache: Mutex<LruCache<String, CachedDir>>,
    _watcher: Mutex<Option<RecommendedWatcher>>,
    watched_dirs: Mutex<HashSet<String>>,
    on_dir_changed: Arc<Mutex<Option<DirChangeCallback>>>,
}

impl FsCacheState {
    pub fn new(capacity: usize) -> Arc<Self> {
        let cap = NonZeroUsize::new(capacity.max(16)).unwrap();
        let on_dir_changed: Arc<Mutex<Option<DirChangeCallback>>> = Arc::new(Mutex::new(None));
        let (change_tx, change_rx) = mpsc::channel::<String>();

        let cb_for_debouncer = Arc::clone(&on_dir_changed);
        let _ = std::thread::Builder::new()
            .name("rfm-fs-watch-debouncer".to_string())
            .spawn(move || {
                let debounce = Duration::from_millis(FS_CHANGE_DEBOUNCE_MS);
                let max_wait = Duration::from_millis(FS_CHANGE_MAX_WAIT_MS);
                let mut pending: HashSet<String> = HashSet::new();

                while let Ok(first_path) = change_rx.recv() {
                    pending.insert(first_path);
                    let batch_start = Instant::now();

                    loop {
                        let remaining = max_wait.saturating_sub(batch_start.elapsed());
                        if remaining.is_zero() {
                            break;
                        }
                        let wait = debounce.min(remaining);
                        match change_rx.recv_timeout(wait) {
                            Ok(next_path) => {
                                pending.insert(next_path);
                            }
                            Err(mpsc::RecvTimeoutError::Timeout) => break,
                            Err(mpsc::RecvTimeoutError::Disconnected) => return,
                        }
                    }

                    if !pending.is_empty() {
                        let mut paths: Vec<String> = pending.drain().collect();
                        paths.sort();
                        let cb_opt = cb_for_debouncer.lock().clone();
                        if let Some(cb) = cb_opt {
                            cb(DirChangedEvent { paths });
                        }
                    }
                }
            });

        let state = Arc::new(Self {
            cache: Mutex::new(LruCache::new(cap)),
            _watcher: Mutex::new(None),
            watched_dirs: Mutex::new(HashSet::new()),
            on_dir_changed,
        });

        let state_clone = Arc::clone(&state);
        if let Ok(watcher) = RecommendedWatcher::new(
            move |res: Result<notify::Event, notify::Error>| {
                if let Ok(event) = res {
                    if !is_relevant_fs_event(&event.kind) {
                        return;
                    }
                    for p in event.paths {
                        if let Some(parent) = p.parent() {
                            state_clone.invalidate_path(parent);
                            let _ = change_tx.send(normalize_dir_watch_key(parent));
                        }
                        state_clone.invalidate_path(&p);
                        let _ = change_tx.send(normalize_dir_watch_key(&p));
                    }
                }
            },
            Config::default(),
        ) {
            *state._watcher.lock() = Some(watcher);
        }

        state
    }

    pub fn set_on_dir_changed(&self, callback: DirChangeCallback) {
        *self.on_dir_changed.lock() = Some(callback);
    }

    pub fn set_app_handle(&self, handle: AppHandle) {
        self.set_on_dir_changed(Arc::new(move |event| {
            let _ = handle.emit("fs://dir-changed", event);
        }));
    }

    pub fn invalidate_path(&self, path: &Path) {
        let key = normalize_path_str(path);
        let mut guard = self.cache.lock();
        guard.pop(&key);
        // 同時處理結尾有無斜線的變體
        let trimmed = key.trim_end_matches('/').to_string();
        guard.pop(&trimmed);
        guard.pop(&format!("{}/", trimmed));
    }

    pub fn clear_all(&self) {
        self.cache.lock().clear();
    }

    pub fn watch_dir(&self, path: &Path) {
        let key = normalize_dir_watch_key(path);
        if key.is_empty() {
            return;
        }
        let mut watched = self.watched_dirs.lock();
        if watched.contains(&key) {
            return;
        }
        if let Some(watcher) = self._watcher.lock().as_mut() {
            if watcher.watch(path, RecursiveMode::NonRecursive).is_ok() {
                watched.insert(key);
            }
        }
    }

    pub fn get(&self, key: &str) -> Option<DirectoryListing> {
        let mut guard = self.cache.lock();
        if let Some(item) = guard.get(key) {
            if item.cached_at.elapsed().as_millis() <= CACHE_TTL_MS {
                let mut listing = item.listing.clone();
                listing.from_cache = true;
                listing.elapsed_ms = 0;
                return Some(listing);
            }
        }
        guard.pop(key);
        None
    }

    pub fn put(&self, key: String, listing: DirectoryListing) {
        let mut guard = self.cache.lock();
        guard.put(
            key,
            CachedDir {
                listing,
                cached_at: Instant::now(),
            },
        );
    }
}

fn system_time_to_ms(t: Result<SystemTime, std::io::Error>) -> u64 {
    t.ok()
        .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_hidden_entry(name: &str, metadata: &fs::Metadata) -> bool {
    if name.starts_with('.') && name.len() > 1 {
        return true;
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        if (metadata.file_attributes() & FILE_ATTRIBUTE_HIDDEN) != 0 {
            return true;
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = metadata;
    }
    false
}

/// 高效能目錄讀取（支援 Rayon 多執行緒平行解析 Metadata 與 LRU 快取）
pub fn read_directory_cached(
    cache_state: &FsCacheState,
    raw_path: &str,
    force_refresh: bool,
) -> Result<DirectoryListing, String> {
    read_directory_cached_with_password(cache_state, raw_path, force_refresh, None)
}

pub fn read_directory_cached_with_password(
    cache_state: &FsCacheState,
    raw_path: &str,
    force_refresh: bool,
    password: Option<&str>,
) -> Result<DirectoryListing, String> {
    if let Some((archive_path, inner_dir)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        let has_password = password.map(|p| !p.is_empty()).unwrap_or(false);
        let cache_key = format!(
            "{}{}{}",
            normalize_path_str(Path::new(&archive_path)),
            crate::archive_preview::ARCHIVE_PATH_SEP,
            inner_dir
        );
        if !force_refresh && !has_password {
            if let Some(cached) = cache_state.get(&cache_key) {
                return Ok(cached);
            }
        }
        let listing = crate::archive_preview::read_archive_directory_with_password(
            &archive_path,
            &inner_dir,
            password,
        )?;
        if !has_password {
            cache_state.put(cache_key, listing.clone());
        }
        return Ok(listing);
    }

    let start = Instant::now();
    let target_path = if raw_path.trim().is_empty() || raw_path == "~" {
        dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
    } else {
        PathBuf::from(raw_path)
    };

    if !target_path.exists() {
        return Err(format!("Path does not exist: {}", raw_path));
    }
    if !target_path.is_dir() {
        return Err(format!("Target path is not a directory: {}", raw_path));
    }

    let canonical = target_path
        .canonicalize()
        .unwrap_or_else(|_| target_path.clone());
    // 若 canonicalize 將虛擬磁碟或網路磁碟轉為無效或不同的根路徑，回退使用原始路徑
    // 對映的網路磁碟 (Z:) canonicalize 後會變成 `\\?\UNC\server\share`，
    // 保留原始磁碟代號路徑，避免麵包屑/上一層導覽跳出磁碟代號
    let canonical_is_unc = canonical.to_string_lossy().starts_with(r"\\?\UNC\");
    let effective_path =
        if canonical_is_unc && !raw_path.starts_with("\\\\") && !raw_path.starts_with("//") {
            target_path
        } else if canonical.exists() {
            canonical
        } else {
            target_path
        };
    let norm_key = normalize_path_str(&effective_path);

    if !force_refresh {
        if let Some(cached) = cache_state.get(&norm_key) {
            return Ok(cached);
        }
    }

    let read_dir = fs::read_dir(&effective_path)
        .map_err(|e| format!("Failed to read directory ({}): {}", norm_key, e))?;
    let raw_entries: Vec<fs::DirEntry> = read_dir.filter_map(|e| e.ok()).collect();

    // 使用 Rayon 平行轉換百萬/萬級目錄項目
    let mut entries: Vec<FileEntry> = raw_entries
        .into_par_iter()
        .filter_map(|entry| {
            let file_name = entry.file_name().to_string_lossy().to_string();
            let entry_path = entry.path();
            let symlink_meta = fs::symlink_metadata(&entry_path).ok()?;
            let is_symlink = symlink_meta.file_type().is_symlink();

            // 若為 symlink，嘗試取得目標 metadata 判定是否為目錄
            let meta = if is_symlink {
                fs::metadata(&entry_path).unwrap_or(symlink_meta)
            } else {
                symlink_meta
            };

            let is_dir = meta.is_dir();
            let size = if is_dir { 0 } else { meta.len() };
            let modified_ms = system_time_to_ms(meta.modified());
            let created_ms = system_time_to_ms(meta.created());
            let is_hidden = is_hidden_entry(&file_name, &meta);
            let is_readonly = meta.permissions().readonly();

            let extension = if is_dir {
                String::new()
            } else {
                entry_path
                    .extension()
                    .map(|ext| ext.to_string_lossy().to_string())
                    .unwrap_or_default()
            };

            let kind = EntryKind::from_extension(&extension, is_dir, is_symlink);

            Some(FileEntry {
                name: file_name,
                path: normalize_path_str(&entry_path),
                is_dir,
                is_symlink,
                is_hidden,
                is_readonly,
                size,
                modified_ms,
                created_ms,
                extension,
                kind,
            })
        })
        .collect();

    // 預設排序：目錄優先，接著依名稱不分大小寫自然排序
    entries.par_sort_unstable_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    let mut total_files = 0usize;
    let mut total_dirs = 0usize;
    let mut total_size = 0u64;
    for item in &entries {
        if item.is_dir {
            total_dirs += 1;
        } else {
            total_files += 1;
            total_size = total_size.saturating_add(item.size);
        }
    }

    let parent_path = effective_path
        .parent()
        .map(normalize_path_str)
        .filter(|p| !p.is_empty() && p != &norm_key);
    let elapsed_ms = start.elapsed().as_millis() as u64;

    let listing = DirectoryListing {
        path: norm_key.clone(),
        parent_path,
        entries,
        total_files,
        total_dirs,
        total_size,
        from_cache: false,
        elapsed_ms,
    };

    cache_state.put(norm_key, listing.clone());
    cache_state.watch_dir(&effective_path);

    Ok(listing)
}

#[cfg(target_os = "windows")]
fn enumerate_windows_logical_volumes(existing: &[VolumeInfo]) -> Vec<VolumeInfo> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
    };

    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_RAMDISK: u32 = 6;

    let mut result = existing.to_vec();
    let mask = unsafe { GetLogicalDrives() };

    for i in 0..26u8 {
        if (mask & (1 << i)) == 0 {
            continue;
        }
        let letter = (b'A' + i) as char;
        let mount_slash = format!("{}:/", letter);

        // 若 sysinfo 已經列出該磁碟代號則跳過
        if result
            .iter()
            .any(|v| v.mount_point.eq_ignore_ascii_case(&mount_slash))
        {
            continue;
        }

        let root_win = format!("{}:\\", letter);
        let root_wide: Vec<u16> = OsStr::new(&root_win)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let drive_type = unsafe { GetDriveTypeW(root_wide.as_ptr()) };
        if drive_type <= 1 {
            continue;
        }

        let mut vol_name_buf = [0u16; 261];
        let mut fs_name_buf = [0u16; 261];
        let vol_ok = unsafe {
            GetVolumeInformationW(
                root_wide.as_ptr(),
                vol_name_buf.as_mut_ptr(),
                vol_name_buf.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                fs_name_buf.as_mut_ptr(),
                fs_name_buf.len() as u32,
            )
        };

        // 若磁碟未就緒 (例如空光碟機或未掛載插槽) 則略過
        if vol_ok == 0 {
            continue;
        }

        let vol_label = String::from_utf16_lossy(
            &vol_name_buf[..vol_name_buf.iter().position(|&c| c == 0).unwrap_or(0)],
        );
        let fs_name = String::from_utf16_lossy(
            &fs_name_buf[..fs_name_buf.iter().position(|&c| c == 0).unwrap_or(0)],
        );

        let mut free_avail = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        unsafe {
            GetDiskFreeSpaceExW(
                root_wide.as_ptr(),
                &mut free_avail,
                &mut total_bytes,
                &mut total_free,
            );
        }

        let display_name = if vol_label.trim().is_empty() {
            format!("{}: (Local Disk)", letter)
        } else {
            format!("{}: ({})", letter, vol_label.trim())
        };

        result.push(VolumeInfo {
            name: display_name,
            mount_point: mount_slash,
            file_system: fs_name,
            total_space: total_bytes,
            available_space: free_avail,
            is_removable: drive_type == DRIVE_REMOVABLE || drive_type == DRIVE_RAMDISK,
        });
    }

    result.sort_by(|a, b| {
        a.mount_point
            .to_ascii_uppercase()
            .cmp(&b.mount_point.to_ascii_uppercase())
    });
    result
}

/// 取得跨平台磁碟區與使用者常用目錄
pub fn get_system_locations() -> SystemLocations {
    let disks = Disks::new_with_refreshed_list();
    let mut volumes = Vec::new();

    for disk in disks.list() {
        let mount = normalize_path_str(disk.mount_point());
        let name = disk.name().to_string_lossy().to_string();
        let trimmed_mount = mount.trim_end_matches('/');
        let display_name = if name.trim().is_empty() {
            #[cfg(target_os = "windows")]
            {
                format!("{} (Local Disk)", trimmed_mount.to_ascii_uppercase())
            }
            #[cfg(not(target_os = "windows"))]
            {
                mount.clone()
            }
        } else {
            format!("{} ({})", trimmed_mount.to_ascii_uppercase(), name.trim())
        };

        volumes.push(VolumeInfo {
            name: display_name,
            mount_point: mount,
            file_system: disk.file_system().to_string_lossy().to_string(),
            total_space: disk.total_space(),
            available_space: disk.available_space(),
            is_removable: disk.is_removable(),
        });
    }

    #[cfg(target_os = "windows")]
    {
        volumes = enumerate_windows_logical_volumes(&volumes);
    }

    volumes.sort_by(|a, b| {
        a.mount_point
            .to_ascii_uppercase()
            .cmp(&b.mount_point.to_ascii_uppercase())
    });

    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
    let home_str = normalize_path_str(&home);

    let mut special_locations = Vec::new();
    let candidates = [
        ("home", "Home", Some(home.clone()), "home"),
        ("desktop", "Desktop", dirs::desktop_dir(), "monitor"),
        ("documents", "Documents", dirs::document_dir(), "file-text"),
        ("downloads", "Downloads", dirs::download_dir(), "download"),
        ("pictures", "Pictures", dirs::picture_dir(), "image"),
        ("music", "Music", dirs::audio_dir(), "music"),
        ("videos", "Videos", dirs::video_dir(), "film"),
    ];

    for (id, label, dir_opt, icon) in candidates {
        if let Some(p) = dir_opt {
            if p.exists() {
                special_locations.push(SpecialLocation {
                    id: id.to_string(),
                    label: label.to_string(),
                    path: normalize_path_str(&p),
                    icon: icon.to_string(),
                });
            }
        }
    }

    SystemLocations {
        os_platform: std::env::consts::OS.to_string(),
        home_dir: home_str,
        volumes,
        special_locations,
    }
}

pub const MAX_PREVIEW_HARD_LIMIT_BYTES: usize = 100 * 1024 * 1024; // 100 MiB OOM hard ceiling

pub fn clamp_preview_max_bytes(custom_max_bytes: Option<usize>) -> usize {
    custom_max_bytes
        .unwrap_or(5 * 1024 * 1024)
        .clamp(1024, MAX_PREVIEW_HARD_LIMIT_BYTES)
}

/// 若截斷位置落在多位元組 UTF-8 字元中間，回退至前一個完整字元邊界，
/// 避免分段預覽時在區塊交界處產生亂碼（U+FFFD）。
pub fn trim_incomplete_utf8_tail(bytes: &[u8]) -> usize {
    let len = bytes.len();
    if len == 0 {
        return 0;
    }

    // 最多往前檢查 3 個 UTF-8 continuation bytes (0b10xxxxxx)
    let mut back = 0usize;
    while back < 3 && back < len && (bytes[len - 1 - back] & 0b1100_0000) == 0b1000_0000 {
        back += 1;
    }

    if back == len {
        // 整個切片都是 continuation bytes，無法回退，保持原長度確保進度前進
        return len;
    }

    let lead_idx = len - 1 - back;
    let lead = bytes[lead_idx];
    let expected_len = if lead < 0x80 {
        1
    } else if (lead & 0b1110_0000) == 0b1100_0000 {
        2
    } else if (lead & 0b1111_0000) == 0b1110_0000 {
        3
    } else if (lead & 0b1111_1000) == 0b1111_0000 {
        4
    } else {
        // 非標準 UTF-8 領頭位元組（例如 Big5/GBK），不截斷
        return len;
    };

    let available = len - lead_idx;
    if available < expected_len && lead_idx > 0 {
        lead_idx
    } else {
        len
    }
}

/// 讀取檔案安全預覽（支援自訂分段大小與 UTF-8 邊界對齊，硬性上限 100MB 防止 OOM）
pub fn read_file_preview(
    raw_path: &str,
    custom_max_bytes: Option<usize>,
) -> Result<FilePreviewData, String> {
    read_file_preview_with_password(raw_path, custom_max_bytes, None, None)
}

pub fn read_file_preview_with_password(
    raw_path: &str,
    custom_max_bytes: Option<usize>,
    password: Option<&str>,
    archive_sessions: Option<&crate::archive_preview::ArchivePreviewSessionStore>,
) -> Result<FilePreviewData, String> {
    if let Some((archive_path, inner_path)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        if inner_path.is_empty() {
            let listing = crate::archive_preview::read_archive_directory_with_password(
                &archive_path,
                &inner_path,
                password,
            )?;
            let name = Path::new(&archive_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| archive_path.clone());
            let modified_ms = fs::metadata(&archive_path)
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            return Ok(FilePreviewData {
                path: raw_path.to_string(),
                name,
                kind: EntryKind::Directory,
                size: 0,
                modified_ms,
                is_binary: false,
                text_preview: None,
                total_lines: None,
                dir_item_count: Some(listing.entries.len()),
                has_more: Some(false),
                loaded_bytes: Some(0),
            });
        }

        let (entry_name, entry_bytes) = if let Some(sessions) = archive_sessions {
            let (_token, cached) = sessions.get_or_read_entry(
                &archive_path,
                &inner_path,
                Some(crate::archive_preview::HARD_MAX_ARCHIVE_ENTRY_BYTES),
                password,
            )?;
            let name = inner_path
                .rsplit('/')
                .next()
                .unwrap_or(&inner_path)
                .to_string();
            (name, cached.bytes.clone())
        } else {
            let entry = crate::archive_preview::read_archive_entry_bytes(
                &archive_path,
                &inner_path,
                Some(crate::archive_preview::HARD_MAX_ARCHIVE_ENTRY_BYTES),
                password,
            )?;
            (entry.name, entry.bytes)
        };

        let ext = Path::new(&entry_name)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("");
        let kind = EntryKind::from_extension(ext, false, false);
        let modified_ms = fs::metadata(&archive_path)
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let total_size = entry_bytes.len() as u64;
        let max_bytes = clamp_preview_max_bytes(custom_max_bytes);
        let to_read = entry_bytes.len().min(max_bytes);
        let mut buffer = entry_bytes[..to_read].to_vec();

        let sample_len = buffer.len().min(1024);
        let is_binary = buffer[..sample_len].contains(&0);

        if !is_binary && (buffer.len() as u64) < total_size {
            let valid_len = trim_incomplete_utf8_tail(&buffer);
            buffer.truncate(valid_len);
        }

        let n = buffer.len();
        let (text_preview, total_lines) = if !is_binary {
            let text = String::from_utf8_lossy(&buffer).to_string();
            let lines = text.lines().count();
            (Some(text), Some(lines))
        } else {
            (None, None)
        };

        let has_more = total_size > n as u64;
        return Ok(FilePreviewData {
            path: raw_path.to_string(),
            name: entry_name,
            kind,
            size: total_size,
            modified_ms,
            is_binary,
            text_preview,
            total_lines,
            dir_item_count: None,
            has_more: Some(has_more),
            loaded_bytes: Some(n),
        });
    }

    let path = PathBuf::from(raw_path);
    if !path.exists() {
        return Err("File or directory does not exist".to_string());
    }

    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| raw_path.to_string());
    let is_dir = meta.is_dir();
    let is_symlink = fs::symlink_metadata(&path)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false);
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    let kind = EntryKind::from_extension(&ext, is_dir, is_symlink);
    let modified_ms = system_time_to_ms(meta.modified());

    if is_dir {
        let count = fs::read_dir(&path)
            .map(|rd| rd.filter_map(|e| e.ok()).count())
            .ok();
        return Ok(FilePreviewData {
            path: normalize_path_str(&path),
            name,
            kind,
            size: 0,
            modified_ms,
            is_binary: false,
            text_preview: None,
            total_lines: None,
            dir_item_count: count,
            has_more: Some(false),
            loaded_bytes: Some(0),
        });
    }

    let size = meta.len();
    // 預設讀取上限 5 MB，並強制限制在 [1 KiB, 100 MiB] 範圍內以防範 OOM
    let max_bytes = clamp_preview_max_bytes(custom_max_bytes);
    let to_read = (size as usize).min(max_bytes);
    let file = fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut buffer = Vec::with_capacity(to_read);
    file.take(to_read as u64)
        .read_to_end(&mut buffer)
        .map_err(|e| e.to_string())?;

    // 檢查前 1024 bytes 是否包含 Null byte 判定是否為二進位檔
    let sample_len = buffer.len().min(1024);
    let is_binary = buffer[..sample_len].contains(&0);

    // 若尚未讀到檔尾且為文字檔，對齊 UTF-8 邊界避免切割多位元組字元
    if !is_binary && (buffer.len() as u64) < size {
        let valid_len = trim_incomplete_utf8_tail(&buffer);
        buffer.truncate(valid_len);
    }

    let n = buffer.len();
    let (text_preview, total_lines) = if !is_binary {
        let text = String::from_utf8_lossy(&buffer).to_string();
        let lines = text.lines().count();
        (Some(text), Some(lines))
    } else {
        (None, None)
    };

    let has_more = size > n as u64;

    Ok(FilePreviewData {
        path: normalize_path_str(&path),
        name,
        kind,
        size,
        modified_ms,
        is_binary,
        text_preview,
        total_lines,
        dir_item_count: None,
        has_more: Some(has_more),
        loaded_bytes: Some(n),
    })
}

/// 讀取檔案分段（支援大檔案動態分頁、載入更多與 UTF-8 邊界對齊）
pub fn read_file_chunk(
    raw_path: &str,
    offset: u64,
    length: usize,
) -> Result<FileChunkData, String> {
    read_file_chunk_with_password(raw_path, offset, length, None, None)
}

pub fn read_file_chunk_with_password(
    raw_path: &str,
    offset: u64,
    length: usize,
    password: Option<&str>,
    archive_sessions: Option<&crate::archive_preview::ArchivePreviewSessionStore>,
) -> Result<FileChunkData, String> {
    if let Some((archive_path, inner_path)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        if inner_path.is_empty() {
            return Err("Cannot read archive root as file chunk".to_string());
        }
        let entry_bytes = if let Some(sessions) = archive_sessions {
            let (_token, cached) = sessions.get_or_read_entry(
                &archive_path,
                &inner_path,
                Some(crate::archive_preview::HARD_MAX_ARCHIVE_ENTRY_BYTES),
                password,
            )?;
            cached.bytes.clone()
        } else {
            crate::archive_preview::read_archive_entry_bytes(
                &archive_path,
                &inner_path,
                Some(crate::archive_preview::HARD_MAX_ARCHIVE_ENTRY_BYTES),
                password,
            )?
            .bytes
        };

        let total_size = entry_bytes.len() as u64;
        if offset >= total_size {
            return Ok(FileChunkData {
                path: raw_path.to_string(),
                offset,
                bytes_read: 0,
                total_size,
                content: String::new(),
                is_binary: false,
                has_more: false,
            });
        }

        let start = offset as usize;
        let max_to_read = length.min((total_size - offset) as usize).min(256 * 1024);
        let mut buffer = entry_bytes[start..start + max_to_read].to_vec();

        let sample_len = buffer.len().min(1024);
        let is_binary = buffer[..sample_len].contains(&0);

        if !is_binary && offset + (buffer.len() as u64) < total_size {
            let valid_len = trim_incomplete_utf8_tail(&buffer);
            buffer.truncate(valid_len);
        }

        let n = buffer.len();
        let content = if !is_binary {
            String::from_utf8_lossy(&buffer).to_string()
        } else {
            String::new()
        };
        let has_more = offset + (n as u64) < total_size;

        return Ok(FileChunkData {
            path: raw_path.to_string(),
            offset,
            bytes_read: n,
            total_size,
            content,
            is_binary,
            has_more,
        });
    }

    let path = PathBuf::from(raw_path);
    if !path.exists() {
        return Err("File does not exist".to_string());
    }
    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.is_dir() {
        return Err("Cannot read directory content as file chunk".to_string());
    }
    let total_size = meta.len();
    if offset >= total_size {
        return Ok(FileChunkData {
            path: normalize_path_str(&path),
            offset,
            bytes_read: 0,
            total_size,
            content: String::new(),
            is_binary: false,
            has_more: false,
        });
    }

    let mut file = fs::File::open(&path).map_err(|e| e.to_string())?;
    file.seek(std::io::SeekFrom::Start(offset))
        .map_err(|e| e.to_string())?;

    let max_to_read = length.min((total_size - offset) as usize).min(256 * 1024);
    let mut buffer = Vec::with_capacity(max_to_read);
    file.take(max_to_read as u64)
        .read_to_end(&mut buffer)
        .map_err(|e| e.to_string())?;

    let sample_len = buffer.len().min(1024);
    let is_binary = buffer[..sample_len].contains(&0);

    if !is_binary && offset + (buffer.len() as u64) < total_size {
        let valid_len = trim_incomplete_utf8_tail(&buffer);
        buffer.truncate(valid_len);
    }

    let n = buffer.len();
    let content = if !is_binary {
        String::from_utf8_lossy(&buffer).to_string()
    } else {
        String::new()
    };

    let has_more = offset + (n as u64) < total_size;

    Ok(FileChunkData {
        path: normalize_path_str(&path),
        offset,
        bytes_read: n,
        total_size,
        content,
        is_binary,
        has_more,
    })
}

/// 產生易讀的檔案類型說明
pub fn get_file_type_description(
    ext: &str,
    is_dir: bool,
    is_symlink: bool,
    kind: EntryKind,
) -> String {
    if is_symlink {
        return "Symbolic Link".to_string();
    }
    if is_dir {
        return "Folder".to_string();
    }
    let lower_ext = ext.to_ascii_lowercase();
    match lower_ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "ico" | "tiff" | "avif" => {
            format!("{} Image (.{})", ext.to_ascii_uppercase(), ext)
        }
        "mp4" | "mkv" | "webm" | "avi" | "mov" | "wmv" | "flv" | "m4v" => {
            format!("{} Video (.{})", ext.to_ascii_uppercase(), ext)
        }
        "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" | "opus" | "wma" => {
            format!("{} Audio (.{})", ext.to_ascii_uppercase(), ext)
        }
        "zip" | "tar" | "gz" | "tgz" | "7z" | "rar" | "bz2" | "xz" | "zst" | "iso" => {
            format!("{} Archive (.{})", ext.to_ascii_uppercase(), ext)
        }
        "rs" => "Rust Source File (.rs)".to_string(),
        "ts" => "TypeScript Source File (.ts)".to_string(),
        "tsx" => "TypeScript React Component (.tsx)".to_string(),
        "js" => "JavaScript Source File (.js)".to_string(),
        "jsx" => "JavaScript React Component (.jsx)".to_string(),
        "py" => "Python Script (.py)".to_string(),
        "go" => "Go Source File (.go)".to_string(),
        "c" | "h" => "C Source / Header File".to_string(),
        "cpp" | "hpp" | "cc" => "C++ Source / Header File".to_string(),
        "java" => "Java Source File (.java)".to_string(),
        "cs" => "C# Source File (.cs)".to_string(),
        "json" => "JSON Data File (.json)".to_string(),
        "yaml" | "yml" => "YAML Configuration (.yaml)".to_string(),
        "toml" => "TOML Configuration (.toml)".to_string(),
        "xml" => "XML Document (.xml)".to_string(),
        "html" | "htm" => "HTML Document (.html)".to_string(),
        "css" | "scss" | "sass" | "less" => "CSS Stylesheet".to_string(),
        "sql" => "SQL Script (.sql)".to_string(),
        "sh" | "bash" | "zsh" => "Shell Script (.sh)".to_string(),
        "ps1" => "PowerShell Script (.ps1)".to_string(),
        "bat" | "cmd" => "Windows Batch File (.bat/.cmd)".to_string(),
        "exe" => "Windows Executable (.exe)".to_string(),
        "msi" => "Windows Installer Package (.msi)".to_string(),
        "md" => "Markdown Document (.md)".to_string(),
        "txt" => "Plain Text Document (.txt)".to_string(),
        "pdf" => "PDF Document (.pdf)".to_string(),
        "doc" | "docx" => "Microsoft Word Document (.docx)".to_string(),
        "xls" | "xlsx" => "Microsoft Excel Spreadsheet (.xlsx)".to_string(),
        "ppt" | "pptx" => "Microsoft PowerPoint Presentation (.pptx)".to_string(),
        "csv" => "CSV Data File (.csv)".to_string(),
        "log" => "Log File (.log)".to_string(),
        _ => {
            if ext.trim().is_empty() {
                format!("{:?} File", kind)
            } else {
                format!("{} File (.{})", ext.to_ascii_uppercase(), ext)
            }
        }
    }
}

/// 讀取檔案或目錄的完整詳細資訊
pub fn get_item_detailed_info(raw_path: &str) -> Result<ItemDetailedInfo, String> {
    let path = if raw_path.trim().is_empty() || raw_path == "~" {
        dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
    } else {
        PathBuf::from(raw_path)
    };
    if !path.exists() {
        return Err("Specified path does not exist".to_string());
    }

    let symlink_meta =
        fs::symlink_metadata(&path).map_err(|e| format!("Failed to read metadata: {}", e))?;
    let is_symlink = symlink_meta.file_type().is_symlink();
    let meta = if is_symlink {
        fs::metadata(&path).unwrap_or_else(|_| symlink_meta.clone())
    } else {
        symlink_meta.clone()
    };

    let is_dir = meta.is_dir();
    let size = if is_dir { 0 } else { meta.len() };
    let modified_ms = system_time_to_ms(meta.modified());
    let created_ms = system_time_to_ms(meta.created());
    let accessed_ms = system_time_to_ms(meta.accessed());

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| normalize_path_str(&path));

    let parent_path = path.parent().map(normalize_path_str).unwrap_or_default();

    let is_hidden = is_hidden_entry(&file_name, &meta);
    let is_readonly = meta.permissions().readonly();

    let extension = if is_dir {
        String::new()
    } else {
        path.extension()
            .map(|ext| ext.to_string_lossy().to_string())
            .unwrap_or_default()
    };

    let kind = EntryKind::from_extension(&extension, is_dir, is_symlink);
    let type_description = get_file_type_description(&extension, is_dir, is_symlink, kind);

    let symlink_target = if is_symlink {
        fs::read_link(&path).ok().map(|t| normalize_path_str(&t))
    } else {
        None
    };

    Ok(ItemDetailedInfo {
        name: file_name,
        path: normalize_path_str(&path),
        parent_path,
        is_dir,
        is_symlink,
        symlink_target,
        is_hidden,
        is_readonly,
        size,
        modified_ms,
        created_ms,
        accessed_ms,
        extension,
        kind,
        type_description,
    })
}

/// 遞迴統計目錄大小、檔案數與子目錄數
pub fn calculate_dir_stats(raw_path: &str) -> Result<DirStats, String> {
    let root = PathBuf::from(raw_path);
    if !root.exists() {
        return Err("Target directory does not exist".to_string());
    }
    if !root.is_dir() {
        return Err("Target path is not a directory".to_string());
    }

    let mut total_files = 0usize;
    let mut total_dirs = 0usize;
    let mut total_bytes = 0u64;

    let mut stack = vec![root];

    while let Some(current_dir) = stack.pop() {
        if let Ok(read_dir) = fs::read_dir(&current_dir) {
            for entry in read_dir.filter_map(|e| e.ok()) {
                let entry_path = entry.path();
                if let Ok(sym_meta) = fs::symlink_metadata(&entry_path) {
                    // 若為符號連結，僅計為 1 筆檔案，不深入遍歷以防止無窮迴圈
                    if sym_meta.file_type().is_symlink() {
                        total_files += 1;
                        total_bytes = total_bytes.saturating_add(sym_meta.len());
                    } else if sym_meta.is_dir() {
                        total_dirs += 1;
                        stack.push(entry_path);
                    } else {
                        total_files += 1;
                        total_bytes = total_bytes.saturating_add(sym_meta.len());
                    }
                }
            }
        }
    }

    Ok(DirStats {
        total_files,
        total_dirs,
        total_bytes,
    })
}

/// 統計多個選取項目的總計資訊（包含遞迴展開目錄）
pub fn calculate_multi_item_stats(paths: Vec<String>) -> Result<DirStats, String> {
    let mut total_files = 0usize;
    let mut total_dirs = 0usize;
    let mut total_bytes = 0u64;

    for raw in paths {
        let p = PathBuf::from(&raw);
        if !p.exists() {
            continue;
        }
        if let Ok(sym_meta) = fs::symlink_metadata(&p) {
            if sym_meta.file_type().is_symlink() {
                total_files += 1;
                total_bytes = total_bytes.saturating_add(sym_meta.len());
            } else if sym_meta.is_dir() {
                total_dirs += 1;
                if let Ok(sub_stats) = calculate_dir_stats(&raw) {
                    total_files += sub_stats.total_files;
                    total_dirs += sub_stats.total_dirs;
                    total_bytes = total_bytes.saturating_add(sub_stats.total_bytes);
                }
            } else {
                total_files += 1;
                total_bytes = total_bytes.saturating_add(sym_meta.len());
            }
        }
    }

    Ok(DirStats {
        total_files,
        total_dirs,
        total_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_item_detailed_info_file_and_dir() {
        let temp_dir =
            std::env::temp_dir().join(format!("rfm_test_details_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let test_file = temp_dir.join("hello.rs");
        fs::write(&test_file, b"fn main() {}").unwrap();

        // 測試檔案詳細資訊
        let file_info = get_item_detailed_info(&test_file.to_string_lossy()).unwrap();
        assert_eq!(file_info.name, "hello.rs");
        assert!(!file_info.is_dir);
        assert_eq!(file_info.extension, "rs");
        assert_eq!(file_info.kind, EntryKind::Code);
        assert!(file_info.type_description.contains("Rust"));
        assert_eq!(file_info.size, 12);
        assert!(file_info.modified_ms > 0);

        // 測試目錄詳細資訊
        let dir_info = get_item_detailed_info(&temp_dir.to_string_lossy()).unwrap();
        assert!(dir_info.is_dir);
        assert_eq!(dir_info.type_description, "Folder");

        // 測試目錄遞迴統計
        let sub_dir = temp_dir.join("sub");
        fs::create_dir_all(&sub_dir).unwrap();
        fs::write(sub_dir.join("subfile.txt"), b"12345").unwrap();

        let stats = calculate_dir_stats(&temp_dir.to_string_lossy()).unwrap();
        assert_eq!(stats.total_files, 2); // hello.rs + subfile.txt
        assert_eq!(stats.total_dirs, 1); // sub
        assert_eq!(stats.total_bytes, 17); // 12 + 5

        // 測試多選項目統計
        let multi_stats = calculate_multi_item_stats(vec![
            test_file.to_string_lossy().to_string(),
            sub_dir.to_string_lossy().to_string(),
        ])
        .unwrap();
        assert_eq!(multi_stats.total_files, 2);
        assert_eq!(multi_stats.total_dirs, 1);
        assert_eq!(multi_stats.total_bytes, 17);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_read_file_preview_and_chunk() {
        let temp_dir =
            std::env::temp_dir().join(format!("rfm_test_preview_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let test_file = temp_dir.join("sample.txt");
        let content =
            "Line 1: Hello World\nLine 2: Rust File Manager\nLine 3: Plugin Architecture\n";
        fs::write(&test_file, content.as_bytes()).unwrap();

        // 測試預設 preview (5MB)
        let preview = read_file_preview(&test_file.to_string_lossy(), None).unwrap();
        assert_eq!(preview.name, "sample.txt");
        assert!(!preview.is_binary);
        assert_eq!(preview.total_lines, Some(3));
        assert!(preview
            .text_preview
            .as_ref()
            .unwrap()
            .contains("Hello World"));
        assert_eq!(preview.has_more, Some(false));
        assert_eq!(preview.loaded_bytes, Some(content.len()));

        // 測試自訂上限 (例如 1024 bytes)
        let custom_preview = read_file_preview(&test_file.to_string_lossy(), Some(1024)).unwrap();
        assert_eq!(custom_preview.has_more, Some(false));

        // 測試 chunk 讀取
        let chunk1 = read_file_chunk(&test_file.to_string_lossy(), 0, 10).unwrap();
        assert_eq!(chunk1.offset, 0);
        assert_eq!(chunk1.bytes_read, 10);
        assert_eq!(chunk1.content, &content[..10]);
        assert!(chunk1.has_more);

        let chunk2 = read_file_chunk(&test_file.to_string_lossy(), 10, 200).unwrap();
        assert_eq!(chunk2.offset, 10);
        assert_eq!(chunk2.content, &content[10..]);
        assert!(!chunk2.has_more);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_get_system_locations_includes_logical_drives() {
        let locs = get_system_locations();
        assert!(!locs.volumes.is_empty());
        for v in &locs.volumes {
            println!(
                "Detected Volume: {} -> {} ({}) total={} free={}",
                v.name, v.mount_point, v.file_system, v.total_space, v.available_space
            );
        }
        #[cfg(target_os = "windows")]
        {
            if Path::new("R:/").exists() {
                assert!(
                    locs.volumes
                        .iter()
                        .any(|v| v.mount_point.eq_ignore_ascii_case("R:/")),
                    "R:/ RamDisk should be detected in volumes list"
                );
                let cache = FsCacheState::new(16);
                let listing = read_directory_cached(&cache, "R:/", true)
                    .expect("Should be able to read R:/ RamDisk directory");
                println!(
                    "R:/ entries count = {}, path = {}",
                    listing.entries.len(),
                    listing.path
                );
            }
        }
    }

    #[test]
    fn test_clamp_preview_max_bytes_prevents_oom() {
        assert_eq!(clamp_preview_max_bytes(None), 5 * 1024 * 1024);
        assert_eq!(clamp_preview_max_bytes(Some(100)), 1024);
        assert_eq!(
            clamp_preview_max_bytes(Some(usize::MAX)),
            MAX_PREVIEW_HARD_LIMIT_BYTES
        );
    }

    #[test]
    fn test_trim_incomplete_utf8_tail_and_multibyte_chunks() {
        // ASCII 與完整 UTF-8 不應被截斷
        assert_eq!(trim_incomplete_utf8_tail(b"hello"), 5);
        let cjk = "繁體中文測試🚀".as_bytes();
        assert_eq!(trim_incomplete_utf8_tail(cjk), cjk.len());

        // 切斷 3-byte 中文字（例如 '中' = 3 bytes，只留 1 或 2 bytes）
        let part_1 = &cjk[..4]; // '繁'(3) + 1 byte of '體'
        assert_eq!(trim_incomplete_utf8_tail(part_1), 3);
        let part_2 = &cjk[..5]; // '繁'(3) + 2 bytes of '體'
        assert_eq!(trim_incomplete_utf8_tail(part_2), 3);

        // 切斷 4-byte emoji（'🚀' 位於最後 4 bytes）
        let emoji_start = cjk.len() - 4;
        assert_eq!(
            trim_incomplete_utf8_tail(&cjk[..emoji_start + 1]),
            emoji_start
        );
        assert_eq!(
            trim_incomplete_utf8_tail(&cjk[..emoji_start + 2]),
            emoji_start
        );
        assert_eq!(
            trim_incomplete_utf8_tail(&cjk[..emoji_start + 3]),
            emoji_start
        );

        // 寫入超過 1024 bytes 的中文檔案，跨區塊讀取再拼接必須完全還原且不含 U+FFFD
        let temp_dir =
            std::env::temp_dir().join(format!("rfm_test_utf8_chunk_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let test_file = temp_dir.join("cjk.efu");
        let full_text = "檔案路徑,大小,修改時間,🚀\n".repeat(120);
        fs::write(&test_file, full_text.as_bytes()).unwrap();

        let first = read_file_preview(&test_file.to_string_lossy(), Some(1024)).unwrap();
        assert!(!first.is_binary);
        assert_eq!(first.has_more, Some(true));
        let mut combined = first.text_preview.unwrap();
        assert!(!combined.contains('\u{FFFD}'));

        let mut offset = first.loaded_bytes.unwrap() as u64;
        while offset < full_text.len() as u64 {
            let chunk = read_file_chunk(&test_file.to_string_lossy(), offset, 1025).unwrap();
            assert!(!chunk.is_binary);
            assert!(!chunk.content.contains('\u{FFFD}'));
            assert!(chunk.bytes_read > 0);
            combined.push_str(&chunk.content);
            offset += chunk.bytes_read as u64;
            if !chunk.has_more {
                break;
            }
        }

        assert_eq!(combined, full_text);
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_read_virtual_archive_file_preview_and_chunks_with_password() {
        use std::io::Write;
        use zip::write::SimpleFileOptions;
        use zip::ZipWriter;

        let temp_dir =
            std::env::temp_dir().join(format!("rfm_test_arch_text_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let zip_path = temp_dir.join("code_pack.zip");
        let code_text = "fn main() {\n    println!(\"繁體中文測試🚀\");\n}\n".repeat(45);

        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .with_aes_encryption(zip::AesMode::Aes256, "arch-pw");
            writer.start_file("src/main.rs", opts).unwrap();
            writer.write_all(code_text.as_bytes()).unwrap();
            writer.finish().unwrap();
        }

        let virtual_path = format!("{}::src/main.rs", normalize_path_str(&zip_path));
        let sessions = crate::archive_preview::ArchivePreviewSessionStore::new();

        // Missing password fails fast with ARCHIVE_PASSWORD_REQUIRED
        let err = read_file_preview_with_password(&virtual_path, Some(1024), None, Some(&sessions))
            .unwrap_err();
        assert!(err.starts_with(crate::archive_preview::ERR_ARCHIVE_PASSWORD_REQUIRED));

        // With password, preview + chunk stitching restores exact UTF-8 text
        let first = read_file_preview_with_password(
            &virtual_path,
            Some(1024),
            Some("arch-pw"),
            Some(&sessions),
        )
        .unwrap();
        assert_eq!(first.name, "main.rs");
        assert!(!first.is_binary);
        assert_eq!(first.has_more, Some(true));
        let mut combined = first.text_preview.unwrap();

        let mut offset = first.loaded_bytes.unwrap() as u64;
        while offset < code_text.len() as u64 {
            let chunk = read_file_chunk_with_password(
                &virtual_path,
                offset,
                1025,
                Some("arch-pw"),
                Some(&sessions),
            )
            .unwrap();
            assert!(!chunk.content.contains('\u{FFFD}'));
            assert!(chunk.bytes_read > 0);
            combined.push_str(&chunk.content);
            offset += chunk.bytes_read as u64;
            if !chunk.has_more {
                break;
            }
        }
        assert_eq!(combined, code_text);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_is_relevant_fs_event_filters_access_only() {
        use notify::event::{AccessKind, CreateKind, ModifyKind, RemoveKind};
        assert!(!is_relevant_fs_event(&EventKind::Access(AccessKind::Any)));
        assert!(is_relevant_fs_event(&EventKind::Create(CreateKind::File)));
        assert!(is_relevant_fs_event(&EventKind::Modify(ModifyKind::Any)));
        assert!(is_relevant_fs_event(&EventKind::Remove(RemoveKind::File)));
    }

    #[test]
    fn test_normalize_dir_watch_key_handles_roots_and_trailing_slashes() {
        assert_eq!(normalize_dir_watch_key(Path::new("/")), "/");
        assert_eq!(
            normalize_dir_watch_key(Path::new("/tmp/rfm_demo/")),
            "/tmp/rfm_demo"
        );
        assert_eq!(normalize_dir_watch_key(Path::new("C:\\")), "C:/");
        assert_eq!(
            normalize_dir_watch_key(Path::new("D:\\work\\demo\\")),
            "D:/work/demo"
        );
    }

    #[test]
    fn test_watch_dir_deduplicates_watched_directories() {
        let temp_dir = std::env::temp_dir().join(format!("rfm_watch_dedup_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();

        let cache = FsCacheState::new(16);
        cache.watch_dir(&temp_dir);
        cache.watch_dir(&temp_dir);
        assert_eq!(cache.watched_dirs.lock().len(), 1);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
