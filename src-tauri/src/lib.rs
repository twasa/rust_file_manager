pub mod archive_preview;
pub mod batch_rename;
pub mod clipboard_ops;
pub mod external_plugins;
pub mod fs_ops;
pub mod logger;
pub mod models;
pub mod native_context_menu;
pub mod queue;
pub mod system_ops;

use archive_preview::{
    cleanup_stale_archive_open_temp_dir, list_archive_images_with_password,
    parse_virtual_archive_path, read_archive_image_with_password, ArchiveImageData,
    ArchiveImageListResult, ArchivePreviewSessionStore, PreparedArchivePreview,
    ARCHIVE_PREVIEW_SCHEME,
};
use batch_rename::{execute_batch_rename, preview_batch_rename, undo_batch_rename};
use clipboard_ops::{get_system_clipboard_files, set_system_clipboard_files, ClipboardFilesResult};
use external_plugins::{
    resolve_plugins_directory, ExternalPluginInstallResult, ExternalPluginManager,
    ExternalPluginScanResult, EXTERNAL_PLUGIN_SCHEME, PLUGIN_IFRAME_CSP,
};
use fs_ops::{
    calculate_dir_stats, calculate_multi_item_stats, get_item_detailed_info, get_system_locations,
    read_directory_cached_with_password, read_file_chunk_with_password,
    read_file_preview_with_password, FsCacheState,
};
use logger::{
    diagnose_config_value, resolve_app_directory, resolve_log_directory, AppLogger, LogFormat,
    LogLevel, StructuredLogRecord,
};
use models::{
    normalize_path_str, BatchRenameExecutionResult, BatchRenamePreviewItem, BatchRenameRule,
    ChecksumAlgorithm, ChecksumProgressEvent, ConflictStrategy, DirStats, DirectoryListing,
    FileChecksumResult, FileChunkData, FilePreviewData, ItemDetailedInfo, QueueRetentionPolicy,
    SystemLocations, TransferConflictItem, TransferJobSnapshot, TransferJobType,
};
use native_context_menu::{
    handle_tauri_menu_event, show_native_context_menu, supports_native_context_menu,
    NativeContextMenuResult,
};
use queue::QueueManager;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use system_ops::{
    compress_items_to_zip, compute_file_checksum_with_progress,
    extract_archive_to_dir_with_password, open_terminal_in_dir,
    open_with_system_default_with_password, reveal_in_os_shell, validate_safe_entry_name,
    ChecksumTaskGuard, ChecksumTaskRegistry,
};
use tauri::{Emitter, Manager, State};

pub struct AppState {
    pub cache: Arc<FsCacheState>,
    pub queue: Arc<QueueManager>,
    pub logger: Arc<AppLogger>,
    pub external_plugins: Arc<ExternalPluginManager>,
    pub archive_sessions: Arc<ArchivePreviewSessionStore>,
    pub checksum_tasks: Arc<ChecksumTaskRegistry>,
}

#[tauri::command]
fn cmd_supports_native_context_menu() -> bool {
    supports_native_context_menu()
}

#[tauri::command]
async fn cmd_show_native_context_menu(
    window: tauri::WebviewWindow,
    state: State<'_, AppState>,
    paths: Vec<String>,
    current_dir: String,
) -> Result<NativeContextMenuResult, String> {
    let cache = Arc::clone(&state.cache);
    let current_dir_for_cache = current_dir.clone();
    let result = tokio::task::spawn_blocking(move || {
        show_native_context_menu(&window, &paths, &current_dir)
    })
    .await
    .map_err(|e| e.to_string())??;

    if result.invoked && !current_dir_for_cache.trim().is_empty() {
        cache.invalidate_path(Path::new(&current_dir_for_cache));
    }
    Ok(result)
}

#[tauri::command]
async fn cmd_get_system_locations() -> Result<SystemLocations, String> {
    tokio::task::spawn_blocking(get_system_locations)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn cmd_read_directory(
    state: State<'_, AppState>,
    path: String,
    force_refresh: Option<bool>,
    password: Option<String>,
) -> Result<DirectoryListing, String> {
    let cache = Arc::clone(&state.cache);
    let sessions = Arc::clone(&state.archive_sessions);
    let force = force_refresh.unwrap_or(false);
    tokio::task::spawn_blocking(move || {
        let effective_pw = parse_virtual_archive_path(&path)
            .and_then(|(arch, _)| sessions.resolve_password(&arch, password.as_deref()));
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        let listing = read_directory_cached_with_password(&cache, &path, force, pw_ref)?;
        if let Some((arch, _)) = parse_virtual_archive_path(&path) {
            sessions.remember_password(&arch, pw_ref);
        }
        Ok(listing)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_read_file_preview(
    state: State<'_, AppState>,
    path: String,
    max_bytes: Option<usize>,
    password: Option<String>,
) -> Result<FilePreviewData, String> {
    let sessions = Arc::clone(&state.archive_sessions);
    tokio::task::spawn_blocking(move || {
        let effective_pw = parse_virtual_archive_path(&path)
            .and_then(|(arch, _)| sessions.resolve_password(&arch, password.as_deref()));
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        read_file_preview_with_password(&path, max_bytes, pw_ref, Some(&sessions))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_read_file_chunk(
    state: State<'_, AppState>,
    path: String,
    offset: u64,
    length: usize,
    password: Option<String>,
) -> Result<FileChunkData, String> {
    let sessions = Arc::clone(&state.archive_sessions);
    tokio::task::spawn_blocking(move || {
        let effective_pw = parse_virtual_archive_path(&path)
            .and_then(|(arch, _)| sessions.resolve_password(&arch, password.as_deref()));
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        read_file_chunk_with_password(&path, offset, length, pw_ref, Some(&sessions))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_get_item_detailed_info(path: String) -> Result<ItemDetailedInfo, String> {
    tokio::task::spawn_blocking(move || get_item_detailed_info(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_calculate_dir_stats(path: String) -> Result<DirStats, String> {
    tokio::task::spawn_blocking(move || calculate_dir_stats(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_calculate_multi_item_stats(paths: Vec<String>) -> Result<DirStats, String> {
    tokio::task::spawn_blocking(move || calculate_multi_item_stats(paths))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_create_directory(
    state: State<'_, AppState>,
    parent_path: String,
    dir_name: String,
) -> Result<String, String> {
    let safe_name = validate_safe_entry_name(&dir_name)?;
    let parent = PathBuf::from(&parent_path);
    let target = parent.join(&safe_name);
    if target.exists() {
        return Err("A file or directory with the same name already exists".to_string());
    }
    fs::create_dir_all(&target).map_err(|e| format!("Failed to create directory: {}", e))?;
    state.cache.invalidate_path(&parent);
    Ok(normalize_path_str(&target))
}

#[tauri::command]
fn cmd_create_file(
    state: State<'_, AppState>,
    parent_path: String,
    file_name: String,
) -> Result<String, String> {
    let safe_name = validate_safe_entry_name(&file_name)?;
    let parent = PathBuf::from(&parent_path);
    let target = parent.join(&safe_name);
    if target.exists() {
        return Err("A file or directory with the same name already exists".to_string());
    }
    fs::File::create(&target).map_err(|e| format!("Failed to create file: {}", e))?;
    state.cache.invalidate_path(&parent);
    Ok(normalize_path_str(&target))
}

#[tauri::command]
fn cmd_rename_item(
    state: State<'_, AppState>,
    path: String,
    new_name: String,
) -> Result<String, String> {
    let safe_name = validate_safe_entry_name(&new_name)?;
    let src = PathBuf::from(&path);
    if !src.exists() {
        return Err("Original item does not exist".to_string());
    }
    let parent = src
        .parent()
        .ok_or_else(|| "Failed to resolve parent directory".to_string())?;
    let dst = parent.join(&safe_name);
    if dst != src && dst.exists() && dst.to_string_lossy().to_lowercase() != src.to_string_lossy().to_lowercase() {
        return Err("Target name already exists".to_string());
    }
    fs::rename(&src, &dst).map_err(|e| format!("Failed to rename item: {}", e))?;
    state.cache.invalidate_path(parent);
    Ok(normalize_path_str(&dst))
}

#[tauri::command]
fn cmd_check_transfer_conflicts(
    sources: Vec<String>,
    destination: String,
) -> Result<Vec<TransferConflictItem>, String> {
    let dest_dir = PathBuf::from(&destination);
    if !dest_dir.exists() {
        return Ok(Vec::new());
    }
    let mut conflicts = Vec::new();
    for src_str in sources {
        let src_path = PathBuf::from(&src_str);
        if !src_path.exists() {
            continue;
        }
        if let Some(fname) = src_path.file_name() {
            let candidate = dest_dir.join(fname);
            if candidate.exists() {
                let src_meta = fs::metadata(&src_path).ok();
                let dst_meta = fs::metadata(&candidate).ok();
                let to_ms = |m: Option<&fs::Metadata>| -> u64 {
                    m.and_then(|meta| meta.modified().ok())
                        .and_then(|st| st.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0)
                };
                conflicts.push(TransferConflictItem {
                    source_path: normalize_path_str(&src_path),
                    target_path: normalize_path_str(&candidate),
                    name: fname.to_string_lossy().to_string(),
                    is_dir: src_path.is_dir(),
                    source_size: src_meta.as_ref().map(|m| m.len()).unwrap_or(0),
                    target_size: dst_meta.as_ref().map(|m| m.len()).unwrap_or(0),
                    source_modified_ms: to_ms(src_meta.as_ref()),
                    target_modified_ms: to_ms(dst_meta.as_ref()),
                });
            }
        }
    }
    Ok(conflicts)
}

#[tauri::command]
fn cmd_enqueue_transfer(
    state: State<'_, AppState>,
    job_type: TransferJobType,
    sources: Vec<String>,
    destination: Option<String>,
    conflict_strategy: Option<ConflictStrategy>,
) -> Result<TransferJobSnapshot, String> {
    if sources.is_empty() {
        return Err("Source list is empty".to_string());
    }
    let strategy = conflict_strategy.unwrap_or(ConflictStrategy::Rename);
    Ok(state
        .queue
        .enqueue_job(job_type, sources, destination, strategy))
}

#[tauri::command]
fn cmd_list_transfer_jobs(state: State<'_, AppState>) -> Vec<TransferJobSnapshot> {
    state.queue.list_jobs()
}

#[tauri::command]
fn cmd_control_transfer_job(
    state: State<'_, AppState>,
    job_id: String,
    action: String,
) -> Result<Vec<TransferJobSnapshot>, String> {
    state.queue.control_job(&job_id, &action)
}

#[tauri::command]
fn cmd_set_queue_retention(
    state: State<'_, AppState>,
    policy: QueueRetentionPolicy,
) -> Vec<TransferJobSnapshot> {
    state.queue.set_retention_policy(policy)
}

#[tauri::command]
fn cmd_preview_batch_rename(
    paths: Vec<String>,
    rule: BatchRenameRule,
) -> Result<Vec<BatchRenamePreviewItem>, String> {
    preview_batch_rename(&paths, &rule)
}

#[tauri::command]
fn cmd_execute_batch_rename(
    state: State<'_, AppState>,
    paths: Vec<String>,
    rule: BatchRenameRule,
) -> Result<BatchRenameExecutionResult, String> {
    let res = execute_batch_rename(&paths, &rule)?;
    if let Some(first) = paths.first() {
        if let Some(parent) = Path::new(first).parent() {
            state.cache.invalidate_path(parent);
        }
    }
    Ok(res)
}

#[tauri::command]
fn cmd_undo_batch_rename(
    state: State<'_, AppState>,
    undo_pairs: Vec<(String, String)>,
) -> Result<usize, String> {
    let count = undo_batch_rename(&undo_pairs)?;
    if let Some((first_cur, _)) = undo_pairs.first() {
        if let Some(parent) = Path::new(first_cur).parent() {
            state.cache.invalidate_path(parent);
        }
    }
    Ok(count)
}

#[tauri::command]
async fn cmd_compute_checksum(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    algorithm: ChecksumAlgorithm,
    task_id: Option<String>,
    password: Option<String>,
) -> Result<FileChecksumResult, String> {
    let sessions = Arc::clone(&state.archive_sessions);
    let registry = Arc::clone(&state.checksum_tasks);
    let effective_task_id = task_id
        .filter(|id| !id.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let emit_task_id = effective_task_id.clone();
    let emit_path = path.clone();

    tokio::task::spawn_blocking(move || {
        let (_guard, cancel_flag) = ChecksumTaskGuard::new(registry, effective_task_id);
        let effective_pw = parse_virtual_archive_path(&path)
            .and_then(|(arch, _)| sessions.resolve_password(&arch, password.as_deref()));
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        let res = compute_file_checksum_with_progress(
            &path,
            algorithm,
            pw_ref,
            Some(&cancel_flag),
            |processed_bytes, total_bytes| {
                let percent = if total_bytes == 0 {
                    100.0
                } else {
                    ((processed_bytes as f64 / total_bytes as f64) * 100.0).min(100.0)
                };
                let _ = app.emit(
                    "checksum-progress",
                    ChecksumProgressEvent {
                        task_id: emit_task_id.clone(),
                        path: emit_path.clone(),
                        algorithm,
                        processed_bytes,
                        total_bytes,
                        percent,
                    },
                );
            },
        )?;
        if let Some((arch, _)) = parse_virtual_archive_path(&path) {
            sessions.remember_password(&arch, pw_ref);
        }
        Ok(res)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_cancel_checksum(state: State<'_, AppState>, task_id: String) -> bool {
    state.checksum_tasks.cancel(&task_id)
}

#[tauri::command]
async fn cmd_open_item(
    state: State<'_, AppState>,
    path: String,
    password: Option<String>,
) -> Result<(), String> {
    let sessions = Arc::clone(&state.archive_sessions);
    tokio::task::spawn_blocking(move || {
        let effective_pw = parse_virtual_archive_path(&path)
            .and_then(|(arch, _)| sessions.resolve_password(&arch, password.as_deref()));
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        open_with_system_default_with_password(&path, pw_ref)?;
        if let Some((arch, _)) = parse_virtual_archive_path(&path) {
            sessions.remember_password(&arch, pw_ref);
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_open_terminal(path: String) -> Result<(), String> {
    open_terminal_in_dir(&path)
}

#[tauri::command]
fn cmd_reveal_in_shell(path: String) -> Result<(), String> {
    reveal_in_os_shell(&path)
}

#[tauri::command]
async fn cmd_list_archive_images(
    state: State<'_, AppState>,
    archive_path: String,
    password: Option<String>,
) -> Result<ArchiveImageListResult, String> {
    let sessions = Arc::clone(&state.archive_sessions);
    tokio::task::spawn_blocking(move || {
        let effective_pw = sessions.resolve_password(&archive_path, password.as_deref());
        let pw_ref = effective_pw.as_deref().or(password.as_deref());
        let res = list_archive_images_with_password(&archive_path, pw_ref)?;
        sessions.remember_password(&archive_path, pw_ref);
        Ok(res)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_read_archive_image(
    archive_path: String,
    entry_path: String,
    max_bytes: Option<u64>,
    password: Option<String>,
) -> Result<ArchiveImageData, String> {
    tokio::task::spawn_blocking(move || {
        read_archive_image_with_password(&archive_path, &entry_path, max_bytes, password.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_prepare_archive_preview(
    state: State<'_, AppState>,
    archive_path: String,
    entry_path: String,
    max_bytes: Option<u64>,
    password: Option<String>,
) -> Result<PreparedArchivePreview, String> {
    let sessions = Arc::clone(&state.archive_sessions);
    tokio::task::spawn_blocking(move || {
        sessions.prepare_entry(&archive_path, &entry_path, max_bytes, password.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_extract_archive(
    state: State<'_, AppState>,
    archive_path: String,
    dest_dir: Option<String>,
    password: Option<String>,
) -> Result<String, String> {
    let cache = Arc::clone(&state.cache);
    let archive_clone = archive_path.clone();
    let out = tokio::task::spawn_blocking(move || {
        extract_archive_to_dir_with_password(&archive_clone, dest_dir, password.as_deref())
    })
    .await
    .map_err(|e| e.to_string())??;
    if let Some(parent) = Path::new(&archive_path).parent() {
        cache.invalidate_path(parent);
    }
    let out_path = Path::new(&out);
    cache.invalidate_path(out_path);
    if let Some(out_parent) = out_path.parent() {
        cache.invalidate_path(out_parent);
    }
    Ok(out)
}

#[tauri::command]
async fn cmd_compress_to_zip(
    state: State<'_, AppState>,
    sources: Vec<String>,
    output_zip_path: String,
) -> Result<String, String> {
    let cache = Arc::clone(&state.cache);
    let out_clone = output_zip_path.clone();
    let res = tokio::task::spawn_blocking(move || compress_items_to_zip(&sources, &out_clone))
        .await
        .map_err(|e| e.to_string())??;
    if let Some(parent) = Path::new(&output_zip_path).parent() {
        cache.invalidate_path(parent);
    }
    Ok(res)
}

#[tauri::command]
fn cmd_clear_cache(state: State<'_, AppState>) {
    state.cache.clear_all();
    state.archive_sessions.clear();
}

/// 取得跨平台預設設定檔路徑（可攜版存放於執行檔同層，唯讀安裝版自動儲存至使用者標準 AppData 目錄）
pub fn resolve_default_config_file() -> PathBuf {
    let app_dir = resolve_app_directory();
    let target = app_dir.join("settings.json");

    // 若為安裝版 (app_dir != exe_dir) 且使用者目錄尚無設定檔，但 exe 同層有範本/預設設定檔，則自動複製為初值
    if !target.exists() {
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(exe_dir) = exe_path.parent() {
                if exe_dir != app_dir {
                    let exe_cfg = exe_dir.join("settings.json");
                    if exe_cfg.exists() {
                        let _ = fs::create_dir_all(&app_dir);
                        let _ = fs::copy(&exe_cfg, &target);
                    }
                }
            }
        }
    }

    let legacy_cfg = app_dir.join("rfm-settings.json");
    if legacy_cfg.exists() {
        legacy_cfg
    } else {
        target
    }
}

/// 初次執行時若 logs 目錄不存在，自動建立預設目錄；若設定檔存在則載入日誌等級與格式
pub fn ensure_default_config_and_logs(logger: &AppLogger) -> PathBuf {
    let log_dir = resolve_log_directory();
    if !log_dir.exists() {
        let _ = fs::create_dir_all(&log_dir);
    }

    let config_path = resolve_default_config_file();
    if let Some(parent) = config_path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    if config_path.exists() {
        if let Ok(content) = fs::read_to_string(&config_path) {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                let cfg = parsed.get("settings").unwrap_or(&parsed);
                if let Some(lvl_str) = cfg.get("logLevel").and_then(|v| v.as_str()) {
                    logger.set_level(LogLevel::parse_str(lvl_str));
                }
                if let Some(fmt_str) = cfg.get("logFormat").and_then(|v| v.as_str()) {
                    if fmt_str.eq_ignore_ascii_case("text") {
                        logger.set_format(LogFormat::Text);
                    } else {
                        logger.set_format(LogFormat::Json);
                    }
                }
            }
        }
    }
    config_path
}

#[tauri::command]
fn cmd_get_default_config_path() -> String {
    normalize_path_str(&resolve_default_config_file())
}

fn is_same_config_path(a: &Path, b: &Path) -> bool {
    let na = normalize_path_str(a);
    let nb = normalize_path_str(b);
    #[cfg(target_os = "windows")]
    {
        na.eq_ignore_ascii_case(&nb)
    }
    #[cfg(not(target_os = "windows"))]
    {
        na == nb
    }
}

fn resolve_restricted_default_config_path(
    requested: Option<String>,
    action_label: &str,
) -> Result<PathBuf, String> {
    let default_path = resolve_default_config_file();
    match requested {
        Some(p) if !p.trim().is_empty() => {
            let candidate = PathBuf::from(p.trim());
            if is_same_config_path(&candidate, &default_path) {
                Ok(default_path)
            } else {
                Err(format!(
                    "Security block: direct config {} is restricted to the default settings file; use the native file dialog for custom paths",
                    action_label
                ))
            }
        }
        _ => Ok(default_path),
    }
}

fn save_config_to_path(logger: &AppLogger, path: &Path, content: String) -> Result<String, String> {
    if content.len() > 5 * 1024 * 1024 {
        logger.log(
            "ERROR",
            "backend::config",
            "config_save_oversize",
            "Settings file exceeds the 5 MB safety limit",
            Some(json!({ "sizeBytes": content.len() })),
        );
        return Err("Settings file exceeds the 5 MB safety limit".to_string());
    }
    if path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref() != Some("json") {
        logger.log(
            "WARN",
            "backend::config",
            "config_save_invalid_ext",
            "Refused to write settings file without .json extension",
            Some(json!({ "path": normalize_path_str(path) })),
        );
        return Err("For security reasons, settings files must use the .json extension".to_string());
    }
    // 驗證是否為合法 JSON
    let parsed: serde_json::Value = serde_json::from_str(&content).map_err(|e| {
        logger.log(
            "ERROR",
            "backend::config",
            "config_save_invalid_json",
            &format!("Invalid settings JSON format: {}", e),
            Some(json!({ "line": e.line(), "column": e.column() })),
        );
        format!("Invalid settings JSON format (line {}, col {}): {}", e.line(), e.column(), e)
    })?;
    let pretty =
        serde_json::to_string_pretty(&parsed).map_err(|e| format!("Failed to format JSON: {}", e))?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create settings directory: {}", e))?;
    }
    fs::write(path, pretty).map_err(|e| {
        logger.log(
            "ERROR",
            "backend::config",
            "config_save_io_error",
            &format!("Failed to write settings file: {}", e),
            Some(json!({ "path": normalize_path_str(path) })),
        );
        format!("Failed to write settings file ({}): {}", path.display(), e)
    })?;

    let saved = normalize_path_str(path);
    logger.log(
        "INFO",
        "backend::config",
        "config_saved",
        "Settings file saved successfully",
        Some(json!({ "path": saved })),
    );
    Ok(saved)
}

fn load_config_from_path(logger: &AppLogger, path: &Path) -> Result<String, String> {
    if !path.exists() {
        return Err(format!("Settings file does not exist: {}", normalize_path_str(path)));
    }
    if path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref() != Some("json") {
        return Err("For security reasons, only .json settings files can be loaded".to_string());
    }
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err("Settings file exceeds the 5 MB safety limit".to_string());
    }
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read settings file ({}): {}", path.display(), e))?;

    // 驗證 JSON 語法，若損毀則記錄詳細行號並自動建立 .corrupted.bak 備份
    let parsed: serde_json::Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(e) => {
            let bak_path = path.with_extension("json.corrupted.bak");
            let _ = fs::copy(path, &bak_path);
            let err_msg = format!(
                "Corrupted settings JSON (line {}, col {}): {} (backed up to {})",
                e.line(),
                e.column(),
                e,
                normalize_path_str(&bak_path)
            );
            logger.log(
                "ERROR",
                "backend::config",
                "config_load_corrupted_json",
                &err_msg,
                Some(json!({
                    "path": normalize_path_str(path),
                    "backupPath": normalize_path_str(&bak_path),
                    "line": e.line(),
                    "column": e.column()
                })),
            );
            return Err(err_msg);
        }
    };

    // 深度診斷欄位結構並記錄警告
    let warnings = diagnose_config_value(&parsed);
    if !warnings.is_empty() {
        logger.log(
            "WARN",
            "backend::config",
            "config_schema_warnings",
            "Loaded settings contain non-standard values; affected fields will use defaults",
            Some(json!({
                "path": normalize_path_str(path),
                "warnings": warnings
            })),
        );
    } else {
        logger.log(
            "INFO",
            "backend::config",
            "config_loaded",
            "Settings file validated and loaded successfully",
            Some(json!({ "path": normalize_path_str(path) })),
        );
    }

    Ok(raw)
}

#[tauri::command]
fn cmd_save_config_file(
    state: State<'_, AppState>,
    target_path: Option<String>,
    content: String,
) -> Result<String, String> {
    let path = resolve_restricted_default_config_path(target_path, "save")?;
    save_config_to_path(&state.logger, &path, content)
}

#[tauri::command]
fn cmd_load_config_file(
    state: State<'_, AppState>,
    source_path: Option<String>,
) -> Result<String, String> {
    let path = resolve_restricted_default_config_path(source_path, "load")?;
    load_config_from_path(&state.logger, &path)
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct ImportConfigResult {
    pub path: String,
    pub content: String,
}

#[tauri::command]
fn cmd_export_config_with_dialog(
    state: State<'_, AppState>,
    content: String,
    default_filename: Option<String>,
) -> Result<Option<String>, String> {
    let filename = default_filename.unwrap_or_else(|| {
        let tag = chrono::Utc::now().format("%Y%m%d").to_string();
        format!("rfm-settings-{}.json", tag)
    });

    let mut dialog = rfd::FileDialog::new()
        .set_title("Export Settings Backup")
        .add_filter("JSON Settings (*.json)", &["json"])
        .set_file_name(&filename);

    if let Some(desktop) = dirs::desktop_dir() {
        dialog = dialog.set_directory(&desktop);
    }

    let file_path = match dialog.save_file() {
        Some(p) => p,
        None => return Ok(None),
    };

    save_config_to_path(&state.logger, &file_path, content).map(Some)
}

#[tauri::command]
fn cmd_import_config_with_dialog(
    state: State<'_, AppState>,
) -> Result<Option<ImportConfigResult>, String> {
    let mut dialog = rfd::FileDialog::new()
        .set_title("Select Settings File to Import (.json)")
        .add_filter("JSON Settings (*.json)", &["json"]);

    if let Some(desktop) = dirs::desktop_dir() {
        dialog = dialog.set_directory(&desktop);
    }

    let file_path = match dialog.pick_file() {
        Some(p) => p,
        None => return Ok(None),
    };

    let path_str = normalize_path_str(&file_path);
    let content = load_config_from_path(&state.logger, &file_path)?;

    Ok(Some(ImportConfigResult {
        path: path_str,
        content,
    }))
}

#[tauri::command]
fn cmd_get_log_file_path(state: State<'_, AppState>) -> String {
    state.logger.get_log_path_str()
}

#[tauri::command]
fn cmd_read_logs(state: State<'_, AppState>, limit: Option<usize>) -> Vec<StructuredLogRecord> {
    state.logger.read_recent_logs(limit.unwrap_or(200))
}

#[tauri::command]
fn cmd_clear_logs(state: State<'_, AppState>) -> Result<(), String> {
    state.logger.clear_logs()?;
    state.logger.log(
        "INFO",
        "backend::logger",
        "logs_cleared",
        "User cleared historical log file",
        None,
    );
    Ok(())
}

#[tauri::command]
fn cmd_set_log_format(state: State<'_, AppState>, format: LogFormat) {
    state.logger.set_format(format);
}

#[tauri::command]
fn cmd_get_log_level(state: State<'_, AppState>) -> String {
    state.logger.get_level().as_str().to_lowercase()
}

#[tauri::command]
fn cmd_set_log_level(state: State<'_, AppState>, level: String) {
    let lvl = LogLevel::parse_str(&level);
    state.logger.set_level(lvl);
    state.logger.log(
        "INFO",
        "backend::logger",
        "log_level_changed",
        &format!("Log level switched to {:?}", lvl),
        None,
    );
}

#[tauri::command]
fn cmd_write_frontend_log(
    state: State<'_, AppState>,
    level: String,
    target: String,
    event: String,
    message: String,
    context: Option<Value>,
) {
    state
        .logger
        .log(&level, &target, &event, &message, context);
}

pub const APP_VERSION: &str = env!("RFM_APP_VERSION");

pub fn format_window_title(version: &str) -> String {
    let clean = version.trim().trim_start_matches('v');
    if clean.is_empty() {
        "Rust File Manager".to_string()
    } else {
        format!("Rust File Manager v{clean}")
    }
}

#[tauri::command]
fn cmd_get_app_version() -> String {
    APP_VERSION.to_string()
}

#[tauri::command]
fn cmd_list_external_plugins(state: State<'_, AppState>) -> ExternalPluginScanResult {
    state.external_plugins.list()
}

#[tauri::command]
fn cmd_reload_external_plugins(state: State<'_, AppState>) -> ExternalPluginScanResult {
    state.external_plugins.reload()
}

#[tauri::command]
fn cmd_open_plugins_dir(state: State<'_, AppState>) -> Result<String, String> {
    let dir = state.external_plugins.plugins_dir();
    if !dir.exists() {
        fs::create_dir_all(dir)
            .map_err(|e| format!("Failed to create plugins directory: {}", e))?;
    }
    let dir_str = normalize_path_str(dir);
    open_with_system_default_with_password(&dir_str, None)?;
    Ok(dir_str)
}

#[tauri::command]
fn cmd_install_external_plugin_with_dialog(
    state: State<'_, AppState>,
) -> Result<Option<ExternalPluginInstallResult>, String> {
    let mut dialog = rfd::FileDialog::new()
        .set_title("Select External Plugin Archive (.zip)")
        .add_filter("Plugin Archive (*.zip, *.rfmp)", &["zip", "rfmp"]);

    if let Some(dir) = dirs::download_dir().or_else(dirs::desktop_dir) {
        dialog = dialog.set_directory(&dir);
    }

    let zip_path = match dialog.pick_file() {
        Some(p) => p,
        None => return Ok(None),
    };

    state.external_plugins.install_from_zip(&zip_path).map(Some)
}

#[tauri::command]
fn cmd_uninstall_external_plugin(
    state: State<'_, AppState>,
    plugin_id: String,
) -> Result<ExternalPluginScanResult, String> {
    state.external_plugins.uninstall(&plugin_id)
}

#[tauri::command]
async fn cmd_get_system_clipboard_files() -> Result<Option<ClipboardFilesResult>, String> {
    tokio::task::spawn_blocking(get_system_clipboard_files)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_set_system_clipboard_files(paths: Vec<String>, is_cut: bool) -> Result<(), String> {
    tokio::task::spawn_blocking(move || set_system_clipboard_files(paths, is_cut))
        .await
        .map_err(|e| e.to_string())?
}

/// 在 Windows 環境下初始化 WebView2 User Data Folder (UDF)
/// 優先將資料夾導向執行檔同層之 data/webview（免安裝 Portable 模式），
/// 若執行檔目錄為系統唯讀（如標準安裝於 Program Files），則自動依目錄 hash 隔離至 AppData，
/// 杜絕多個安裝實例或開發版本共用同一 WebView2 本地快取與 LocalStorage 造成狀態污染。
#[cfg(target_os = "windows")]
pub fn init_webview2_environment() {
    if std::env::var("WEBVIEW2_USER_DATA_FOLDER").is_err() {
        let app_dir = resolve_app_directory();
        let _ = fs::create_dir_all(&app_dir);
        let portable_webview_dir = app_dir.join("data").join("webview");

        // 測試 app_dir 是否具有寫入權限
        let test_file = app_dir.join(".write_test");
        let is_writable = fs::write(&test_file, b"ok").is_ok();
        if is_writable {
            let _ = fs::remove_file(test_file);
            let _ = fs::create_dir_all(&portable_webview_dir);
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &portable_webview_dir);
        } else if let Some(local_app_data) = dirs::data_local_dir() {
            use std::collections::hash_map::DefaultHasher;
            use std::hash::{Hash, Hasher};
            let mut hasher = DefaultHasher::new();
            app_dir.hash(&mut hasher);
            let dir_hash = format!("{:016x}", hasher.finish());

            let instance_dir = local_app_data
                .join("io.github.twasa.rustfilemanager")
                .join("instances")
                .join(&dir_hash)
                .join("EBWebView");
            let _ = fs::create_dir_all(&instance_dir);
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &instance_dir);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    init_webview2_environment();

    let logger = AppLogger::new();
    AppLogger::install_panic_hook(Arc::clone(&logger));
    ensure_default_config_and_logs(&logger);
    cleanup_stale_archive_open_temp_dir();
    let cache = FsCacheState::new(128);
    let queue = QueueManager::new(Arc::clone(&cache));
    let external_plugins =
        ExternalPluginManager::new(resolve_plugins_directory(), Arc::clone(&logger));
    let protocol_plugins = Arc::clone(&external_plugins);
    let archive_sessions = ArchivePreviewSessionStore::new();
    let protocol_archive_sessions = Arc::clone(&archive_sessions);
    let checksum_tasks = Arc::new(ChecksumTaskRegistry::default());

    tauri::Builder::default()
        .plugin(tauri_plugin_drag::init())
        .register_uri_scheme_protocol(ARCHIVE_PREVIEW_SCHEME, move |_ctx, request| {
            let uri_path = request.uri().path();
            let range_header = request
                .headers()
                .get("range")
                .and_then(|v| v.to_str().ok());
            let is_head = request.method().as_str().eq_ignore_ascii_case("HEAD");
            let res = protocol_archive_sessions.resolve_http_request(uri_path, range_header, is_head);
            let mut builder = tauri::http::Response::builder()
                .status(res.status)
                .header("Content-Type", res.content_type)
                .header("Content-Length", res.content_length.to_string())
                .header("Access-Control-Allow-Origin", "*")
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'")
                .header("Cache-Control", "no-store");
            if res.accept_ranges {
                builder = builder.header("Accept-Ranges", "bytes");
            }
            if let Some(content_range) = res.content_range {
                builder = builder.header("Content-Range", content_range);
            }
            builder.body(res.body).unwrap_or_else(|_| {
                tauri::http::Response::builder()
                    .status(500)
                    .body(Vec::new())
                    .expect("fallback archive response")
            })
        })
        .register_uri_scheme_protocol(EXTERNAL_PLUGIN_SCHEME, move |_ctx, request| {
            let uri_path = request.uri().path();
            match protocol_plugins.resolve_request_asset(uri_path) {
                Ok((bytes, mime, is_html)) => {
                    let mut builder = tauri::http::Response::builder()
                        .status(200)
                        .header("Content-Type", mime)
                        .header("Access-Control-Allow-Origin", "*")
                        .header("X-Content-Type-Options", "nosniff");
                    if is_html {
                        builder = builder.header("Content-Security-Policy", PLUGIN_IFRAME_CSP);
                    }
                    builder.body(bytes).unwrap_or_else(|_| {
                        tauri::http::Response::builder()
                            .status(500)
                            .body(b"Failed to build plugin response".to_vec())
                            .expect("fallback response")
                    })
                }
                Err((status, msg)) => tauri::http::Response::builder()
                    .status(status)
                    .header("Content-Type", "text/plain; charset=utf-8")
                    .header("X-Content-Type-Options", "nosniff")
                    .body(msg.into_bytes())
                    .unwrap_or_else(|_| {
                        tauri::http::Response::builder()
                            .status(500)
                            .body(Vec::new())
                            .expect("fallback error response")
                    }),
            }
        })
        .manage(AppState {
            cache: Arc::clone(&cache),
            queue: Arc::clone(&queue),
            logger: Arc::clone(&logger),
            external_plugins: Arc::clone(&external_plugins),
            archive_sessions: Arc::clone(&archive_sessions),
            checksum_tasks: Arc::clone(&checksum_tasks),
        })
        .setup(move |app| {
            let state = app.state::<AppState>();
            state.queue.set_app_handle(app.handle().clone());
            state.cache.set_app_handle(app.handle().clone());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(&format_window_title(APP_VERSION));
            }
            Ok(())
        })
        .on_menu_event(|_app, event| {
            handle_tauri_menu_event(event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            cmd_get_app_version,
            cmd_supports_native_context_menu,
            cmd_show_native_context_menu,
            cmd_get_system_locations,
            cmd_read_directory,
            cmd_read_file_preview,
            cmd_read_file_chunk,
            cmd_get_item_detailed_info,
            cmd_calculate_dir_stats,
            cmd_calculate_multi_item_stats,
            cmd_create_directory,
            cmd_create_file,
            cmd_rename_item,
            cmd_check_transfer_conflicts,
            cmd_enqueue_transfer,
            cmd_list_transfer_jobs,
            cmd_control_transfer_job,
            cmd_set_queue_retention,
            cmd_preview_batch_rename,
            cmd_execute_batch_rename,
            cmd_undo_batch_rename,
            cmd_compute_checksum,
            cmd_cancel_checksum,
            cmd_open_item,
            cmd_open_terminal,
            cmd_reveal_in_shell,
            cmd_list_archive_images,
            cmd_read_archive_image,
            cmd_prepare_archive_preview,
            cmd_extract_archive,
            cmd_compress_to_zip,
            cmd_clear_cache,
            cmd_get_default_config_path,
            cmd_save_config_file,
            cmd_load_config_file,
            cmd_export_config_with_dialog,
            cmd_import_config_with_dialog,
            cmd_get_log_file_path,
            cmd_read_logs,
            cmd_clear_logs,
            cmd_set_log_format,
            cmd_get_log_level,
            cmd_set_log_level,
            cmd_write_frontend_log,
            cmd_get_system_clipboard_files,
            cmd_set_system_clipboard_files,
            cmd_list_external_plugins,
            cmd_reload_external_plugins,
            cmd_open_plugins_dir,
            cmd_install_external_plugin_with_dialog,
            cmd_uninstall_external_plugin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_default_config_path_filename() {
        let p = resolve_default_config_file();
        let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        assert!(fname == "settings.json" || fname == "rfm-settings.json");
    }

    #[test]
    fn test_format_window_title_and_app_version() {
        assert!(!APP_VERSION.trim().is_empty());
        assert_eq!(format_window_title("0.12.0"), "Rust File Manager v0.12.0");
        assert_eq!(format_window_title("v0.12.0"), "Rust File Manager v0.12.0");
        assert_eq!(
            format_window_title("0.12.0-2-gabc1234"),
            "Rust File Manager v0.12.0-2-gabc1234"
        );
        assert_eq!(format_window_title(""), "Rust File Manager");
    }

    #[test]
    fn test_ensure_default_config_and_logs_creation() {
        let temp_dir = std::env::temp_dir().join(format!("rfm_test_{}", uuid::Uuid::new_v4()));
        let _ = fs::create_dir_all(&temp_dir);

        let _logger = AppLogger::new();
        let cfg_path = temp_dir.join("settings.json");
        assert!(!cfg_path.exists());

        let default_config = json!({
            "app": "rust-file-manager",
            "schemaVersion": 1,
            "settings": {
                "confirmDelete": true,
                "logLevel": "error"
            }
        });
        fs::write(&cfg_path, serde_json::to_string(&default_config).unwrap()).unwrap();
        assert!(cfg_path.exists());

        let content = fs::read_to_string(&cfg_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&content).unwrap();
        assert_eq!(
            parsed.get("settings").and_then(|s| s.get("logLevel")).and_then(|v| v.as_str()),
            Some("error")
        );
        assert_eq!(
            parsed.get("settings").and_then(|s| s.get("confirmDelete")).and_then(|v| v.as_bool()),
            Some(true)
        );

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_restricted_config_path_blocks_arbitrary_json_writes() {
        let default_path = resolve_default_config_file();
        assert!(resolve_restricted_default_config_path(None, "save").is_ok());
        assert!(resolve_restricted_default_config_path(
            Some(normalize_path_str(&default_path)),
            "save"
        )
        .is_ok());

        let arbitrary = std::env::temp_dir().join("arbitrary_target.json");
        let err = resolve_restricted_default_config_path(
            Some(normalize_path_str(&arbitrary)),
            "save",
        )
        .unwrap_err();
        assert!(err.contains("Security block"), "unexpected err: {}", err);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn test_init_webview2_environment() {
        init_webview2_environment();
        let val = std::env::var("WEBVIEW2_USER_DATA_FOLDER");
        assert!(val.is_ok(), "WEBVIEW2_USER_DATA_FOLDER should be configured on Windows");
    }
}
