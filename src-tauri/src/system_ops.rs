use crate::models::{normalize_path_str, ChecksumAlgorithm, FileChecksumResult};
use flate2::read::GzDecoder;
use md5::Md5;
use parking_lot::Mutex;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, UNIX_EPOCH};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const MAX_ARCHIVE_ENTRIES: usize = 50_000;
const MAX_ARCHIVE_UNCOMPRESSED_BYTES: u64 = 4 * 1024 * 1024 * 1024; // 4 GiB Zip Bomb ceiling

/// 驗證單一檔案或目錄名稱是否安全（禁止路徑穿越 `..`、斜線、控制字元與 Windows 保留設備名）
pub fn validate_safe_entry_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Name cannot be empty".to_string());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Name cannot be '.' or '..'".to_string());
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return Err("Name contains invalid path or control characters".to_string());
    }

    // 檢查 Windows 保留設備名稱 (CON, PRN, AUX, NUL, COM1..9, LPT1..9)
    let stem_upper = trimmed
        .split('.')
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    const RESERVED_NAMES: &[&str] = &[
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if RESERVED_NAMES.contains(&stem_upper.as_str()) {
        return Err(format!("\"{}\" is a reserved OS device name", trimmed));
    }

    Ok(trimmed.to_string())
}

/// 檢查壓縮檔內部清單是否包含 Zip Slip 路徑穿越攻擊（如 `../../evil` 或絕對路徑 `/etc/passwd`、`C:\`）
pub fn validate_archive_entries_list(entries_output: &str) -> Result<(), String> {
    for raw_line in entries_output.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        // 檢查是否以斜線、反斜線開頭，或包含磁碟機代號 ':'
        if line.starts_with('/') || line.starts_with('\\') || line.contains(':') {
            return Err(format!(
                "Security block (Zip Slip protection): archive contains absolute path entry \"{}\"",
                line
            ));
        }

        let normalized = line.replace('\\', "/");
        let path = Path::new(&normalized);
        for comp in path.components() {
            match comp {
                Component::ParentDir => {
                    return Err(format!(
                        "Security block (Zip Slip protection): archive contains parent traversal entry \"{}\"",
                        line
                    ));
                }
                Component::RootDir | Component::Prefix(_) => {
                    return Err(format!(
                        "Security block (Zip Slip protection): archive contains root path entry \"{}\"",
                        line
                    ));
                }
                _ => {}
            }
        }
    }
    Ok(())
}

const CHECKSUM_PROGRESS_INTERVAL: Duration = Duration::from_millis(80);
const CHECKSUM_CHUNK_SIZE: usize = 512 * 1024;

/// 追蹤進行中的檔案雜湊計算任務，支援依 `task_id` 即時取消
#[derive(Default)]
pub struct ChecksumTaskRegistry {
    tasks: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl ChecksumTaskRegistry {
    pub fn register(&self, task_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.tasks
            .lock()
            .insert(task_id.to_string(), Arc::clone(&flag));
        flag
    }

    pub fn cancel(&self, task_id: &str) -> bool {
        if let Some(flag) = self.tasks.lock().get(task_id) {
            flag.store(true, Ordering::Relaxed);
            true
        } else {
            false
        }
    }

    pub fn unregister(&self, task_id: &str) {
        self.tasks.lock().remove(task_id);
    }
}

pub struct ChecksumTaskGuard {
    registry: Arc<ChecksumTaskRegistry>,
    task_id: String,
}

impl ChecksumTaskGuard {
    pub fn new(registry: Arc<ChecksumTaskRegistry>, task_id: String) -> (Self, Arc<AtomicBool>) {
        let flag = registry.register(&task_id);
        (Self { registry, task_id }, flag)
    }
}

impl Drop for ChecksumTaskGuard {
    fn drop(&mut self) {
        self.registry.unregister(&self.task_id);
    }
}

enum ActiveHasher {
    Sha256(Sha256),
    Md5(Md5),
}

impl ActiveHasher {
    fn new(algorithm: ChecksumAlgorithm) -> Self {
        match algorithm {
            ChecksumAlgorithm::Sha256 => Self::Sha256(Sha256::new()),
            ChecksumAlgorithm::Md5 => Self::Md5(Md5::new()),
        }
    }

    fn update(&mut self, data: &[u8]) {
        match self {
            Self::Sha256(h) => h.update(data),
            Self::Md5(h) => h.update(data),
        }
    }

    fn finalize_hex(self) -> String {
        match self {
            Self::Sha256(h) => format!("{:x}", h.finalize()),
            Self::Md5(h) => format!("{:x}", h.finalize()),
        }
    }
}

fn metadata_modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 計算單一檔案的指定雜湊演算法（SHA-256 或 MD5），支援進度回呼與即時取消
pub fn compute_file_checksum_with_progress<F>(
    raw_path: &str,
    algorithm: ChecksumAlgorithm,
    password: Option<&str>,
    cancel_flag: Option<&AtomicBool>,
    mut on_progress: F,
) -> Result<FileChecksumResult, String>
where
    F: FnMut(u64, u64),
{
    let start = Instant::now();
    let is_cancelled = || {
        cancel_flag
            .map(|flag| flag.load(Ordering::Relaxed))
            .unwrap_or(false)
    };

    if let Some((archive_path, inner_path)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        if inner_path.is_empty() {
            return Err("Checksums can only be computed for files".to_string());
        }
        let modified_ms = fs::metadata(&archive_path)
            .map(|m| metadata_modified_ms(&m))
            .unwrap_or(0);
        if is_cancelled() {
            return Ok(FileChecksumResult {
                path: raw_path.to_string(),
                size: 0,
                modified_ms,
                algorithm,
                digest: None,
                cancelled: true,
                elapsed_ms: start.elapsed().as_millis() as u64,
            });
        }
        let entry = crate::archive_preview::read_archive_entry_bytes(
            &archive_path,
            &inner_path,
            Some(crate::archive_preview::HARD_MAX_ARCHIVE_ENTRY_BYTES),
            password,
        )?;
        let total_bytes = entry.size;
        let mut hasher = ActiveHasher::new(algorithm);
        let mut processed_bytes: u64 = 0;
        let mut last_emit = Instant::now();
        on_progress(0, total_bytes);

        for chunk in entry.bytes.chunks(CHECKSUM_CHUNK_SIZE) {
            if is_cancelled() {
                return Ok(FileChecksumResult {
                    path: raw_path.to_string(),
                    size: total_bytes,
                    modified_ms,
                    algorithm,
                    digest: None,
                    cancelled: true,
                    elapsed_ms: start.elapsed().as_millis() as u64,
                });
            }
            hasher.update(chunk);
            processed_bytes += chunk.len() as u64;
            if last_emit.elapsed() >= CHECKSUM_PROGRESS_INTERVAL {
                on_progress(processed_bytes, total_bytes);
                last_emit = Instant::now();
            }
        }
        on_progress(total_bytes, total_bytes);
        return Ok(FileChecksumResult {
            path: raw_path.to_string(),
            size: total_bytes,
            modified_ms,
            algorithm,
            digest: Some(hasher.finalize_hex()),
            cancelled: false,
            elapsed_ms: start.elapsed().as_millis() as u64,
        });
    }

    let path = PathBuf::from(raw_path);
    if !path.is_file() {
        return Err("Checksums can only be computed for files".to_string());
    }

    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    let total_bytes = meta.len();
    let modified_ms = metadata_modified_ms(&meta);
    let normalized_path = normalize_path_str(&path);
    let mut file = fs::File::open(&path).map_err(|e| e.to_string())?;

    let mut hasher = ActiveHasher::new(algorithm);
    let mut buf = vec![0u8; CHECKSUM_CHUNK_SIZE];
    let mut processed_bytes: u64 = 0;
    let mut last_emit = Instant::now();
    on_progress(0, total_bytes);

    loop {
        if is_cancelled() {
            return Ok(FileChecksumResult {
                path: normalized_path,
                size: total_bytes,
                modified_ms,
                algorithm,
                digest: None,
                cancelled: true,
                elapsed_ms: start.elapsed().as_millis() as u64,
            });
        }
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        processed_bytes += n as u64;
        if last_emit.elapsed() >= CHECKSUM_PROGRESS_INTERVAL {
            on_progress(processed_bytes, total_bytes);
            last_emit = Instant::now();
        }
    }

    on_progress(processed_bytes, total_bytes);
    Ok(FileChecksumResult {
        path: normalized_path,
        size: total_bytes,
        modified_ms,
        algorithm,
        digest: Some(hasher.finalize_hex()),
        cancelled: false,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

/// 跨平台使用系統預設程式開啟檔案或目錄（支援虛擬壓縮檔條目）
pub fn open_with_system_default(raw_path: &str) -> Result<(), String> {
    open_with_system_default_with_password(raw_path, None)
}

pub fn open_with_system_default_with_password(
    raw_path: &str,
    password: Option<&str>,
) -> Result<(), String> {
    if let Some((archive_path, inner_path)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        if inner_path.is_empty() {
            return open::that(&archive_path).map_err(|e| {
                format!("Failed to open with default app ({}): {}", archive_path, e)
            });
        }
        let temp_path = crate::archive_preview::extract_single_archive_entry_to_temp(
            &archive_path,
            &inner_path,
            password,
        )?;
        return open::that(&temp_path).map_err(|e| {
            format!(
                "Failed to open extracted archive entry ({}): {}",
                temp_path.display(),
                e
            )
        });
    }
    open::that(raw_path).map_err(|e| format!("Failed to open with default app ({}): {}", raw_path, e))
}

/// 跨平台在指定目錄開啟終端機 (Windows PowerShell 7 / wt, macOS Terminal, Linux x-terminal-emulator)
pub fn open_terminal_in_dir(raw_path: &str) -> Result<(), String> {
    let path = if let Some((archive_path, _)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        PathBuf::from(archive_path)
    } else {
        PathBuf::from(raw_path)
    };
    let target_dir = if path.is_dir() {
        path
    } else {
        path.parent()
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."))
    };

    #[cfg(target_os = "windows")]
    {
        // 優先嘗試開啟 Windows Terminal (wt.exe) 指向 pwsh，否則直接啟動 pwsh 或 powershell
        if Command::new("wt.exe")
            .args(["-d", &target_dir.to_string_lossy()])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        if Command::new("pwsh.exe")
            .current_dir(&target_dir)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        Command::new("powershell.exe")
            .current_dir(&target_dir)
            .spawn()
            .map_err(|e| format!("Failed to launch terminal: {}", e))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-a", "Terminal", &target_dir.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Failed to launch macOS Terminal: {}", e))?;
        Ok(())
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let terminals = [
            "x-terminal-emulator",
            "gnome-terminal",
            "konsole",
            "xfce4-terminal",
            "alacritty",
            "kitty",
            "xterm",
        ];
        for term in terminals {
            if Command::new(term).current_dir(&target_dir).spawn().is_ok() {
                return Ok(());
            }
        }
        Err("No supported Linux terminal emulator found".to_string())
    }
}

/// 在原生系統檔案總管 (Explorer / Finder / Nautilus) 中顯示並標示該項目
pub fn reveal_in_os_shell(raw_path: &str) -> Result<(), String> {
    let path = if let Some((archive_path, _)) =
        crate::archive_preview::parse_virtual_archive_path(raw_path)
    {
        PathBuf::from(archive_path)
    } else {
        PathBuf::from(raw_path)
    };
    if !path.exists() {
        return Err("Target path does not exist".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let win_path = path.to_string_lossy().replace('/', "\\");
        Command::new("explorer.exe")
            .arg(format!("/select,{}", win_path))
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path.to_string_lossy()])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let dir = if path.is_dir() {
            path
        } else {
            path.parent()
                .map(|p| p.to_path_buf())
                .unwrap_or_else(|| PathBuf::from("."))
        };
        open::that(dir).map_err(|e| e.to_string())
    }
}

/// 驗證壓縮檔內的單一相對路徑（防範 Zip Slip、絕對路徑、磁碟代號與 Windows 保留設備名）
pub fn validate_archive_relative_path(raw_entry: &str) -> Result<PathBuf, String> {
    let trimmed = raw_entry.trim();
    if trimmed.is_empty() {
        return Err("Security block (Zip Slip protection): empty archive entry path".to_string());
    }
    if trimmed.starts_with('/') || trimmed.starts_with('\\') || trimmed.contains(':') || trimmed.contains('\0') {
        return Err(format!(
            "Security block (Zip Slip protection): archive contains absolute or invalid path entry \"{}\"",
            trimmed
        ));
    }

    let normalized = trimmed.replace('\\', "/");
    let stripped = normalized.trim_end_matches('/');
    if stripped.is_empty() {
        return Ok(PathBuf::new());
    }

    let mut safe_rel = PathBuf::new();
    for comp in Path::new(stripped).components() {
        match comp {
            Component::CurDir => {}
            Component::Normal(seg) => {
                let seg_str = seg.to_string_lossy();
                let validated = validate_safe_entry_name(&seg_str).map_err(|e| {
                    format!(
                        "Security block (Zip Slip protection): invalid archive entry segment \"{}\" ({})",
                        trimmed, e
                    )
                })?;
                safe_rel.push(validated);
            }
            Component::ParentDir => {
                return Err(format!(
                    "Security block (Zip Slip protection): archive contains parent traversal entry \"{}\"",
                    trimmed
                ));
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(format!(
                    "Security block (Zip Slip protection): archive contains root path entry \"{}\"",
                    trimmed
                ));
            }
        }
    }

    Ok(safe_rel)
}

/// 確保解析後的父目錄完全位於目標解壓根目錄內，且路徑中不含任何符號連結
fn ensure_contained_parent_dir(canon_root: &Path, target_path: &Path) -> Result<(), String> {
    let parent = target_path
        .parent()
        .ok_or_else(|| "Failed to resolve parent directory for archive entry".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create extraction subdirectory: {}", e))?;
    let canon_parent = fs::canonicalize(parent)
        .map_err(|e| format!("Failed to canonicalize extraction directory: {}", e))?;
    if !canon_parent.starts_with(canon_root) {
        return Err("Security block: extracted path escapes target directory".to_string());
    }
    Ok(())
}

/// 以位元組上限安全串流複製，防範偽造檔頭之 Zip Bomb 攻擊
fn copy_bounded<R: Read, W: Write>(
    reader: &mut R,
    writer: &mut W,
    total_written: &mut u64,
    max_total_bytes: u64,
) -> Result<(), String> {
    let remaining = max_total_bytes.saturating_sub(*total_written);
    let mut limited = reader.take(remaining.saturating_add(1));
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = limited
            .read(&mut buf)
            .map_err(|e| format!("Failed to read archive entry data: {}", e))?;
        if n == 0 {
            break;
        }
        *total_written = total_written.saturating_add(n as u64);
        if *total_written > max_total_bytes {
            return Err(format!(
                "Security block (Zip Bomb protection): extracted size exceeds limit ({} bytes)",
                max_total_bytes
            ));
        }
        writer
            .write_all(&buf[..n])
            .map_err(|e| format!("Failed to write extracted file: {}", e))?;
    }
    Ok(())
}

fn extract_zip_with_limits(
    archive: &Path,
    out_dir: &Path,
    max_entries: usize,
    max_total_bytes: u64,
    password: Option<&str>,
) -> Result<(), String> {
    let file = File::open(archive).map_err(|e| format!("Failed to open zip archive: {}", e))?;
    let mut zip = ZipArchive::new(file)
        .map_err(|e| format!("Failed to read zip archive structure: {}", e))?;

    if zip.len() > max_entries {
        return Err(format!(
            "Security block (Zip Bomb protection): archive contains too many entries ({} > {})",
            zip.len(),
            max_entries
        ));
    }

    fs::create_dir_all(out_dir)
        .map_err(|e| format!("Failed to create extraction directory: {}", e))?;
    let canon_root = fs::canonicalize(out_dir)
        .map_err(|e| format!("Failed to canonicalize extraction directory: {}", e))?;

    let mut total_written: u64 = 0;
    let pw = password.filter(|p| !p.is_empty());

    for i in 0..zip.len() {
        let is_encrypted = zip
            .by_index_raw(i)
            .map_err(|e| format!("Failed to inspect zip entry #{}: {}", i, e))?
            .encrypted();

        let mut entry = if is_encrypted {
            let Some(pass) = pw else {
                return Err(crate::archive_preview::format_archive_password_error(
                    false,
                    "ZIP entry is encrypted",
                ));
            };
            zip.by_index_decrypt(i, pass.as_bytes()).map_err(|e| {
                let msg = e.to_string();
                if matches!(e, zip::result::ZipError::InvalidPassword)
                    || msg.to_ascii_lowercase().contains("password")
                {
                    crate::archive_preview::format_archive_password_error(true, &msg)
                } else {
                    format!("Failed to decrypt zip entry #{}: {}", i, msg)
                }
            })?
        } else {
            zip.by_index(i)
                .map_err(|e| format!("Failed to read zip entry #{}: {}", i, e))?
        };

        let raw_name = entry
            .name()
            .map_err(|e| format!("Failed to decode zip entry #{} name: {}", i, e))?
            .into_owned();

        // 拒絕符號連結與非一般檔案（防範 Symlink Slip / 特殊裝置檔）
        if entry.is_symlink() {
            return Err(format!(
                "Security block (Symlink Slip protection): archive contains symbolic link \"{}\"",
                raw_name
            ));
        }
        if let Some(mode) = entry.unix_mode() {
            let file_type = mode & 0o170000;
            if file_type != 0 && file_type != 0o100000 && file_type != 0o040000 {
                return Err(format!(
                    "Security block (Symlink Slip protection): archive contains disallowed special entry \"{}\"",
                    raw_name
                ));
            }
        }

        let rel_path = validate_archive_relative_path(&raw_name)?;
        if rel_path.as_os_str().is_empty() {
            continue;
        }

        let target_path = canon_root.join(&rel_path);
        if entry.is_dir() {
            fs::create_dir_all(&target_path)
                .map_err(|e| format!("Failed to create directory: {}", e))?;
            let canon_dir = fs::canonicalize(&target_path)
                .map_err(|e| format!("Failed to verify extracted directory: {}", e))?;
            if !canon_dir.starts_with(&canon_root) {
                return Err("Security block: extracted directory escapes target directory".to_string());
            }
        } else {
            ensure_contained_parent_dir(&canon_root, &target_path)?;
            if let Ok(meta) = fs::symlink_metadata(&target_path) {
                if meta.file_type().is_symlink() {
                    return Err("Security block: refusing to overwrite symbolic link".to_string());
                }
            }
            let mut out_file = File::create(&target_path)
                .map_err(|e| format!("Failed to create extracted file: {}", e))?;
            copy_bounded(&mut entry, &mut out_file, &mut total_written, max_total_bytes)?;
        }
    }

    Ok(())
}

fn extract_tar_reader_with_limits<R: Read>(
    reader: R,
    out_dir: &Path,
    max_entries: usize,
    max_total_bytes: u64,
) -> Result<(), String> {
    let mut tar = tar::Archive::new(reader);
    fs::create_dir_all(out_dir)
        .map_err(|e| format!("Failed to create extraction directory: {}", e))?;
    let canon_root = fs::canonicalize(out_dir)
        .map_err(|e| format!("Failed to canonicalize extraction directory: {}", e))?;

    let entries = tar
        .entries()
        .map_err(|e| format!("Failed to read tar archive entries: {}", e))?;

    let mut entry_count: usize = 0;
    let mut total_written: u64 = 0;

    for entry_res in entries {
        entry_count += 1;
        if entry_count > max_entries {
            return Err(format!(
                "Security block (Zip Bomb protection): archive contains too many entries (> {})",
                max_entries
            ));
        }

        let mut entry = entry_res
            .map_err(|e| format!("Failed to inspect tar entry: {}", e))?;
        let entry_type = entry.header().entry_type();

        let raw_path = entry
            .path()
            .map_err(|e| format!("Failed to decode tar entry path: {}", e))?
            .to_string_lossy()
            .to_string();

        match entry_type {
            tar::EntryType::Symlink | tar::EntryType::Link => {
                return Err(format!(
                    "Security block (Symlink Slip protection): archive contains link entry \"{}\"",
                    raw_path
                ));
            }
            tar::EntryType::Char | tar::EntryType::Block | tar::EntryType::Fifo => {
                return Err(format!(
                    "Security block: archive contains special device entry \"{}\"",
                    raw_path
                ));
            }
            tar::EntryType::Directory => {
                let rel_path = validate_archive_relative_path(&raw_path)?;
                if rel_path.as_os_str().is_empty() {
                    continue;
                }
                let target_path = canon_root.join(&rel_path);
                fs::create_dir_all(&target_path)
                    .map_err(|e| format!("Failed to create directory: {}", e))?;
                let canon_dir = fs::canonicalize(&target_path)
                    .map_err(|e| format!("Failed to verify extracted directory: {}", e))?;
                if !canon_dir.starts_with(&canon_root) {
                    return Err("Security block: extracted directory escapes target directory".to_string());
                }
            }
            tar::EntryType::Regular | tar::EntryType::Continuous => {
                let rel_path = validate_archive_relative_path(&raw_path)?;
                if rel_path.as_os_str().is_empty() {
                    continue;
                }
                let target_path = canon_root.join(&rel_path);
                ensure_contained_parent_dir(&canon_root, &target_path)?;
                if let Ok(meta) = fs::symlink_metadata(&target_path) {
                    if meta.file_type().is_symlink() {
                        return Err("Security block: refusing to overwrite symbolic link".to_string());
                    }
                }
                let mut out_file = File::create(&target_path)
                    .map_err(|e| format!("Failed to create extracted file: {}", e))?;
                copy_bounded(&mut entry, &mut out_file, &mut total_written, max_total_bytes)?;
            }
            // 忽略 PAX / GNU metadata header 條目
            _ => {}
        }
    }

    Ok(())
}

/// 純 Rust 跨平台安全解壓縮（支援 `.zip`, `.tar`, `.tar.gz`, `.tgz`，防範 Zip Slip、Symlink Slip、參數注入與 Zip Bomb）
pub fn extract_archive_with_limits(
    archive_path: &str,
    dest_dir: Option<String>,
    max_entries: usize,
    max_total_bytes: u64,
) -> Result<String, String> {
    extract_archive_with_limits_and_password(
        archive_path,
        dest_dir,
        max_entries,
        max_total_bytes,
        None,
    )
}

pub fn extract_archive_with_limits_and_password(
    archive_path: &str,
    dest_dir: Option<String>,
    max_entries: usize,
    max_total_bytes: u64,
    password: Option<&str>,
) -> Result<String, String> {
    let archive = PathBuf::from(archive_path);
    if !archive.is_file() {
        return Err("Archive file does not exist".to_string());
    }

    let file_name_lower = archive
        .file_name()
        .map(|s| s.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();

    let parent = archive
        .parent()
        .ok_or_else(|| "Failed to resolve archive parent directory".to_string())?;
    let stem = if file_name_lower.ends_with(".tar.gz") {
        let fname = archive
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "extracted".to_string());
        fname[..fname.len().saturating_sub(7)].to_string()
    } else {
        archive
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "extracted".to_string())
    };
    let safe_stem = if stem.trim().is_empty() {
        "extracted".to_string()
    } else {
        stem
    };

    let out_dir = match dest_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => parent.join(safe_stem),
    };

    if file_name_lower.ends_with(".zip") || file_name_lower.ends_with(".cbz") {
        extract_zip_with_limits(&archive, &out_dir, max_entries, max_total_bytes, password)?;
    } else if file_name_lower.ends_with(".tar.gz") || file_name_lower.ends_with(".tgz") {
        let file = File::open(&archive).map_err(|e| format!("Failed to open archive: {}", e))?;
        let decoder = GzDecoder::new(file);
        extract_tar_reader_with_limits(decoder, &out_dir, max_entries, max_total_bytes)?;
    } else if file_name_lower.ends_with(".tar") {
        let file = File::open(&archive).map_err(|e| format!("Failed to open archive: {}", e))?;
        extract_tar_reader_with_limits(file, &out_dir, max_entries, max_total_bytes)?;
    } else {
        return Err(
            "Unsupported archive format (supported: .zip, .tar, .tar.gz, .tgz)".to_string(),
        );
    }

    Ok(normalize_path_str(&out_dir))
}

/// 跨平台安全解壓縮入口（套用預設 Zip Bomb 上限）
pub fn extract_archive_to_dir(archive_path: &str, dest_dir: Option<String>) -> Result<String, String> {
    extract_archive_to_dir_with_password(archive_path, dest_dir, None)
}

pub fn extract_archive_to_dir_with_password(
    archive_path: &str,
    dest_dir: Option<String>,
    password: Option<&str>,
) -> Result<String, String> {
    extract_archive_with_limits_and_password(
        archive_path,
        dest_dir,
        MAX_ARCHIVE_ENTRIES,
        MAX_ARCHIVE_UNCOMPRESSED_BYTES,
        password,
    )
}

/// 純 Rust 將選取的多個檔案或目錄壓縮為 `.zip` 壓縮檔（不呼叫外部 CLI，杜絕參數注入與符號連結跟隨）
pub fn compress_items_to_zip(sources: &[String], output_zip_path: &str) -> Result<String, String> {
    if sources.is_empty() {
        return Err("No items selected for compression".to_string());
    }
    let out_pb = PathBuf::from(output_zip_path);
    if let Some(parent) = out_pb.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create output directory: {}", e))?;
    }

    let out_file = File::create(&out_pb)
        .map_err(|e| format!("Failed to create zip output file: {}", e))?;
    let mut zip_writer = ZipWriter::new(out_file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    for src in sources {
        let src_path = PathBuf::from(src);
        let sym_meta = fs::symlink_metadata(&src_path)
            .map_err(|e| format!("Failed to inspect source \"{}\": {}", src, e))?;
        if sym_meta.file_type().is_symlink() {
            // 安全略過符號連結，避免將外部敏感目錄打包進壓縮檔
            continue;
        }

        let base_name = src_path
            .file_name()
            .ok_or_else(|| format!("Invalid source path: {}", src))?
            .to_string_lossy()
            .to_string();

        if sym_meta.is_file() {
            zip_writer
                .start_file(&base_name, options)
                .map_err(|e| format!("Failed to add file to zip: {}", e))?;
            let mut f = File::open(&src_path)
                .map_err(|e| format!("Failed to read source file: {}", e))?;
            io::copy(&mut f, &mut zip_writer)
                .map_err(|e| format!("Failed to write file into zip: {}", e))?;
        } else if sym_meta.is_dir() {
            for entry in WalkDir::new(&src_path).follow_links(false).into_iter().filter_map(|e| e.ok()) {
                let entry_path = entry.path();
                if entry.file_type().is_symlink() {
                    continue;
                }
                let rel = entry_path
                    .strip_prefix(&src_path)
                    .map_err(|e| e.to_string())?;
                let zip_entry_name = if rel.as_os_str().is_empty() {
                    format!("{}/", base_name)
                } else {
                    let rel_str = rel.to_string_lossy().replace('\\', "/");
                    if entry.file_type().is_dir() {
                        format!("{}/{}/", base_name, rel_str)
                    } else {
                        format!("{}/{}", base_name, rel_str)
                    }
                };

                if entry.file_type().is_dir() {
                    zip_writer
                        .add_directory(&zip_entry_name, options)
                        .map_err(|e| format!("Failed to add directory to zip: {}", e))?;
                } else if entry.file_type().is_file() {
                    zip_writer
                        .start_file(&zip_entry_name, options)
                        .map_err(|e| format!("Failed to add file to zip: {}", e))?;
                    let mut f = File::open(entry_path)
                        .map_err(|e| format!("Failed to read source file: {}", e))?;
                    io::copy(&mut f, &mut zip_writer)
                        .map_err(|e| format!("Failed to write file into zip: {}", e))?;
                }
            }
        }
    }

    zip_writer
        .finish()
        .map_err(|e| format!("Failed to finalize zip archive: {}", e))?;

    Ok(normalize_path_str(&out_pb))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_zip_slip_path_traversal_prevention() {
        // 合法的壓縮檔路徑清單
        let safe_list = "folder/\nfolder/sub/file.txt\nREADME.md\n";
        assert!(validate_archive_entries_list(safe_list).is_ok());

        // 含 `../` 的 Zip Slip 路徑穿越
        let traversal_unix = "folder/\n../../etc/cron.d/backdoor\n";
        assert!(validate_archive_entries_list(traversal_unix).is_err());

        // 含 `..\` 的 Windows Zip Slip 路徑穿越
        let traversal_win = "normal.txt\n..\\..\\Windows\\System32\\evil.dll\n";
        assert!(validate_archive_entries_list(traversal_win).is_err());

        // 含絕對路徑或磁碟代號
        assert!(validate_archive_entries_list("/etc/passwd\n").is_err());
        assert!(validate_archive_entries_list("C:\\Windows\\win.ini\n").is_err());
    }

    #[test]
    fn test_validate_safe_entry_name() {
        assert!(validate_safe_entry_name("project_2026.txt").is_ok());
        assert!(validate_safe_entry_name("..").is_err());
        assert!(validate_safe_entry_name("../secret").is_err());
        assert!(validate_safe_entry_name("sub\\file.txt").is_err());
        assert!(validate_safe_entry_name("CON.txt").is_err());
        assert!(validate_safe_entry_name("nul").is_err());
    }

    #[test]
    fn test_pure_rust_zip_roundtrip_including_dash_prefixed_filenames() {
        let temp_root = std::env::temp_dir().join(format!("rfm_zip_rt_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(temp_root.join("sub")).unwrap();

        let dash_file = temp_root.join("--checkpoint-action=exec=sh.txt");
        let nested_file = temp_root.join("sub").join("hello.txt");
        fs::write(&dash_file, b"safe dash content").unwrap();
        fs::write(&nested_file, b"nested content").unwrap();

        let zip_path = temp_root.join("out.zip");
        let res = compress_items_to_zip(
            &[
                dash_file.to_string_lossy().to_string(),
                temp_root.join("sub").to_string_lossy().to_string(),
            ],
            &zip_path.to_string_lossy(),
        );
        assert!(res.is_ok(), "compress failed: {:?}", res);

        let extract_dir = temp_root.join("extracted");
        let ext_res = extract_archive_to_dir(
            &zip_path.to_string_lossy(),
            Some(extract_dir.to_string_lossy().to_string()),
        );
        assert!(ext_res.is_ok(), "extract failed: {:?}", ext_res);
        assert_eq!(
            fs::read_to_string(extract_dir.join("--checkpoint-action=exec=sh.txt")).unwrap(),
            "safe dash content"
        );
        assert_eq!(
            fs::read_to_string(extract_dir.join("sub").join("hello.txt")).unwrap(),
            "nested content"
        );

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_zip_slip_and_symlink_slip_blocked_in_pure_rust_extractor() {
        let temp_root = std::env::temp_dir().join(format!("rfm_zip_sec_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_root).unwrap();

        // 1. Zip Slip archive
        let slip_zip = temp_root.join("slip.zip");
        {
            let f = File::create(&slip_zip).unwrap();
            let mut zw = ZipWriter::new(f);
            zw.start_file("../escaped.txt", SimpleFileOptions::default()).unwrap();
            zw.write_all(b"evil").unwrap();
            zw.finish().unwrap();
        }
        let out_slip = temp_root.join("out_slip");
        let err = extract_archive_to_dir(
            &slip_zip.to_string_lossy(),
            Some(out_slip.to_string_lossy().to_string()),
        )
        .unwrap_err();
        assert!(err.contains("Zip Slip"), "unexpected err: {}", err);
        assert!(!temp_root.join("escaped.txt").exists());

        // 2. Symlink Slip inside tar.gz
        let symlink_tgz = temp_root.join("symlink.tar.gz");
        {
            let f = File::create(&symlink_tgz).unwrap();
            let enc = flate2::write::GzEncoder::new(f, flate2::Compression::default());
            let mut tb = tar::Builder::new(enc);
            let mut header = tar::Header::new_gnu();
            header.set_entry_type(tar::EntryType::Symlink);
            header.set_size(0);
            header.set_cksum();
            tb.append_link(&mut header, "escape_link", "/etc").unwrap();
            tb.finish().unwrap();
        }
        let out_sym = temp_root.join("out_sym");
        let err = extract_archive_to_dir(
            &symlink_tgz.to_string_lossy(),
            Some(out_sym.to_string_lossy().to_string()),
        )
        .unwrap_err();
        assert!(err.contains("Symlink Slip"), "unexpected err: {}", err);

        // 3. Zip Bomb byte ceiling
        let bomb_zip = temp_root.join("bomb.zip");
        {
            let f = File::create(&bomb_zip).unwrap();
            let mut zw = ZipWriter::new(f);
            zw.start_file("big.txt", SimpleFileOptions::default()).unwrap();
            zw.write_all(&vec![b'A'; 2048]).unwrap();
            zw.finish().unwrap();
        }
        let out_bomb = temp_root.join("out_bomb");
        let err = extract_archive_with_limits(
            &bomb_zip.to_string_lossy(),
            Some(out_bomb.to_string_lossy().to_string()),
            100,
            512,
        )
        .unwrap_err();
        assert!(err.contains("Zip Bomb"), "unexpected err: {}", err);

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_tar_gz_roundtrip_extraction() {
        let temp_root = std::env::temp_dir().join(format!("rfm_tgz_rt_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_root).unwrap();

        let tgz_path = temp_root.join("bundle.tar.gz");
        {
            let f = File::create(&tgz_path).unwrap();
            let enc = flate2::write::GzEncoder::new(f, flate2::Compression::default());
            let mut tb = tar::Builder::new(enc);
            let data = b"hello tar.gz";
            let mut header = tar::Header::new_gnu();
            header.set_size(data.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            tb.append_data(&mut header, "docs/readme.txt", &data[..]).unwrap();
            tb.finish().unwrap();
        }

        let out_dir = extract_archive_to_dir(&tgz_path.to_string_lossy(), None).unwrap();
        assert_eq!(
            fs::read_to_string(PathBuf::from(&out_dir).join("docs").join("readme.txt")).unwrap(),
            "hello tar.gz"
        );

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_compute_file_checksum_for_virtual_archive_entry() {
        let temp_root =
            std::env::temp_dir().join(format!("rfm_arch_hash_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_root).unwrap();

        let zip_path = temp_root.join("hash.zip");
        let payload = b"checksum-payload";
        {
            let f = File::create(&zip_path).unwrap();
            let mut zw = ZipWriter::new(f);
            let opts = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Deflated)
                .with_aes_encryption(zip::AesMode::Aes256, "hash-pw");
            zw.start_file("sub/data.bin", opts).unwrap();
            zw.write_all(payload).unwrap();
            zw.finish().unwrap();
        }

        let virtual_path = format!("{}::sub/data.bin", normalize_path_str(&zip_path));
        let err = compute_file_checksum_with_progress(
            &virtual_path,
            ChecksumAlgorithm::Sha256,
            None,
            None,
            |_, _| {},
        )
        .unwrap_err();
        assert!(err.starts_with(crate::archive_preview::ERR_ARCHIVE_PASSWORD_REQUIRED));

        let sha_res = compute_file_checksum_with_progress(
            &virtual_path,
            ChecksumAlgorithm::Sha256,
            Some("hash-pw"),
            None,
            |_, _| {},
        )
        .unwrap();
        assert_eq!(sha_res.path, virtual_path);
        assert_eq!(sha_res.size, payload.len() as u64);
        assert!(!sha_res.cancelled);
        assert_eq!(sha_res.digest.as_deref().unwrap().len(), 64);

        let md5_res = compute_file_checksum_with_progress(
            &virtual_path,
            ChecksumAlgorithm::Md5,
            Some("hash-pw"),
            None,
            |_, _| {},
        )
        .unwrap();
        assert!(!md5_res.cancelled);
        assert_eq!(md5_res.digest.as_deref().unwrap().len(), 32);

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_compute_file_checksum_progress_and_cancel() {
        let temp_root =
            std::env::temp_dir().join(format!("rfm_file_hash_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&temp_root).unwrap();

        let file_path = temp_root.join("sample.bin");
        let payload = vec![0xABu8; 1024 * 1024]; // 1 MiB
        fs::write(&file_path, &payload).unwrap();

        let mut progress_points = Vec::new();
        let res = compute_file_checksum_with_progress(
            &file_path.to_string_lossy(),
            ChecksumAlgorithm::Sha256,
            None,
            None,
            |done, total| progress_points.push((done, total)),
        )
        .unwrap();
        assert!(!res.cancelled);
        assert_eq!(res.size, payload.len() as u64);
        assert_eq!(res.digest.as_deref().unwrap().len(), 64);
        assert_eq!(progress_points.first(), Some(&(0, payload.len() as u64)));
        assert_eq!(
            progress_points.last(),
            Some(&(payload.len() as u64, payload.len() as u64))
        );

        let registry = Arc::new(ChecksumTaskRegistry::default());
        let (_guard, cancel_flag) =
            ChecksumTaskGuard::new(Arc::clone(&registry), "task-cancel-test".to_string());
        assert!(registry.cancel("task-cancel-test"));
        let cancelled = compute_file_checksum_with_progress(
            &file_path.to_string_lossy(),
            ChecksumAlgorithm::Md5,
            None,
            Some(&cancel_flag),
            |_, _| {},
        )
        .unwrap();
        assert!(cancelled.cancelled);
        assert!(cancelled.digest.is_none());

        let _ = fs::remove_dir_all(&temp_root);
    }
}
