use crate::models::normalize_path_str;
use chrono::Utc;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

const MAX_LOG_FILE_BYTES: u64 = 5 * 1024 * 1024; // 單一檔案上限 5 MB，超過自動輪替 (Rotation)

/// 日誌輸出格式（預設為 JSON Lines `.jsonl`，便於 Loki / ELK / Datadog / jq 收集與查詢）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LogFormat {
    #[default]
    Json,
    Text,
}

/// 日誌等級（預設為 ERROR，僅記錄 ERROR 與 PANIC 嚴重等級，避免產生大量雜訊）
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LogLevel {
    Debug = 0,
    Info = 1,
    Warn = 2,
    #[default]
    Error = 3,
    Panic = 4,
}

impl LogLevel {
    pub fn parse_str(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "DEBUG" => LogLevel::Debug,
            "INFO" => LogLevel::Info,
            "WARN" | "WARNING" => LogLevel::Warn,
            "PANIC" | "FATAL" => LogLevel::Panic,
            _ => LogLevel::Error,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            LogLevel::Debug => "DEBUG",
            LogLevel::Info => "INFO",
            LogLevel::Warn => "WARN",
            LogLevel::Error => "ERROR",
            LogLevel::Panic => "PANIC",
        }
    }
}

/// 單筆結構化日誌記錄
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructuredLogRecord {
    pub timestamp: String,
    pub level: String,
    pub target: String,
    pub event: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<Value>,
    pub pid: u32,
    pub os: String,
}

pub struct AppLogger {
    format: Mutex<LogFormat>,
    level: Mutex<LogLevel>,
    write_lock: Mutex<()>,
    log_path: PathBuf,
}

impl AppLogger {
    pub fn new() -> Arc<Self> {
        let log_dir = resolve_log_directory();
        let _ = fs::create_dir_all(&log_dir);
        let log_path = log_dir.join("rfm.jsonl");

        Arc::new(Self {
            format: Mutex::new(LogFormat::Json),
            level: Mutex::new(LogLevel::Error),
            write_lock: Mutex::new(()),
            log_path,
        })
    }

    pub fn install_panic_hook(logger: Arc<Self>) {
        let prev_hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |panic_info| {
            let location = panic_info
                .location()
                .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
                .unwrap_or_else(|| "unknown".to_string());

            let payload = if let Some(s) = panic_info.payload().downcast_ref::<&str>() {
                (*s).to_string()
            } else if let Some(s) = panic_info.payload().downcast_ref::<String>() {
                s.clone()
            } else {
                "Unknown panic payload".to_string()
            };

            logger.log(
                "PANIC",
                "backend::panic",
                "unhandled_panic",
                &format!("Unhandled application panic: {}", payload),
                Some(json!({
                    "location": location,
                    "thread": std::thread::current().name().unwrap_or("unnamed")
                })),
            );
            prev_hook(panic_info);
        }));
    }

    pub fn set_format(&self, fmt: LogFormat) {
        *self.format.lock() = fmt;
        self.log(
            "INFO",
            "backend::logger",
            "log_format_changed",
            &format!("Log output format switched to {:?}", fmt),
            None,
        );
    }

    pub fn get_format(&self) -> LogFormat {
        *self.format.lock()
    }

    pub fn set_level(&self, level: LogLevel) {
        *self.level.lock() = level;
    }

    pub fn get_level(&self) -> LogLevel {
        *self.level.lock()
    }

    pub fn get_log_path_str(&self) -> String {
        normalize_path_str(&self.log_path)
    }

    pub fn log(
        &self,
        level: &str,
        target: &str,
        event: &str,
        message: &str,
        context: Option<Value>,
    ) {
        let rec_level = LogLevel::parse_str(level);
        if rec_level < *self.level.lock() {
            return;
        }

        let record = StructuredLogRecord {
            timestamp: Utc::now().to_rfc3339(),
            level: level.to_ascii_uppercase(),
            target: target.to_string(),
            event: event.to_string(),
            message: message.to_string(),
            context,
            pid: std::process::id(),
            os: std::env::consts::OS.to_string(),
        };

        let _guard = self.write_lock.lock();
        self.rotate_if_needed();

        if let Some(parent) = self.log_path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        if let Ok(mut file) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log_path)
        {
            let fmt = *self.format.lock();
            match fmt {
                LogFormat::Json => {
                    if let Ok(json_line) = serde_json::to_string(&record) {
                        let _ = writeln!(file, "{}", json_line);
                    }
                }
                LogFormat::Text => {
                    let ctx_str = record
                        .context
                        .as_ref()
                        .map(|c| format!(" | context={}", c))
                        .unwrap_or_default();
                    let _ = writeln!(
                        file,
                        "{} [{:<5}] [{}] ({}) {}{}",
                        record.timestamp,
                        record.level,
                        record.target,
                        record.event,
                        record.message,
                        ctx_str
                    );
                }
            }
        }
    }

    fn rotate_if_needed(&self) {
        if let Ok(meta) = fs::metadata(&self.log_path) {
            if meta.len() >= MAX_LOG_FILE_BYTES {
                let backup = self.log_path.with_extension("jsonl.1");
                let _ = fs::rename(&self.log_path, backup);
            }
        }
    }

    /// 讀取最近 N 筆日誌記錄（自動相容解析 JSON Lines 或純文字行）
    pub fn read_recent_logs(&self, limit: usize) -> Vec<StructuredLogRecord> {
        let _guard = self.write_lock.lock();
        if !self.log_path.exists() {
            return Vec::new();
        }
        let file = match fs::File::open(&self.log_path) {
            Ok(f) => f,
            Err(_) => return Vec::new(),
        };
        let reader = BufReader::new(file);
        let mut records = Vec::new();

        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(rec) = serde_json::from_str::<StructuredLogRecord>(trimmed) {
                records.push(rec);
            } else {
                records.push(StructuredLogRecord {
                    timestamp: Utc::now().to_rfc3339(),
                    level: "INFO".to_string(),
                    target: "raw_text".to_string(),
                    event: "legacy_line".to_string(),
                    message: trimmed.to_string(),
                    context: None,
                    pid: std::process::id(),
                    os: std::env::consts::OS.to_string(),
                });
            }
        }

        let max_items = limit.clamp(1, 1000);
        if records.len() > max_items {
            records.split_off(records.len() - max_items)
        } else {
            records
        }
    }

    pub fn clear_logs(&self) -> Result<(), String> {
        let _guard = self.write_lock.lock();
        if self.log_path.exists() {
            fs::write(&self.log_path, "").map_err(|e| format!("Failed to clear log file: {}", e))?;
        }
        Ok(())
    }
}

/// 檢測目標目錄是否具備寫入權限（透過建立並移除極小的臨時測試檔）
pub fn is_directory_writable(dir: &Path) -> bool {
    if !dir.exists() || !dir.is_dir() {
        return false;
    }
    let probe = dir.join(format!(".rfm_perm_probe_{}", std::process::id()));
    if fs::write(&probe, b"ok").is_ok() {
        let _ = fs::remove_file(&probe);
        true
    } else {
        false
    }
}

pub const PORTABLE_FLAG_FILENAME: &str = "portable.flag";

/// 根據顯式可攜標記 (`portable.flag` 或環境變數 `RFM_PORTABLE=1`) 判定應用程式基底目錄
/// 避免從 Downloads 等可寫入目錄執行時遭到同目錄檔案劫持或污染下載資料夾。
pub fn resolve_app_directory_for_exe(
    exe_dir: Option<&Path>,
    portable_env: bool,
    fallback_base: PathBuf,
) -> PathBuf {
    if let Some(dir) = exe_dir {
        let has_marker = portable_env || dir.join(PORTABLE_FLAG_FILENAME).is_file();
        if has_marker && is_directory_writable(dir) {
            return dir.to_path_buf();
        }
    }
    fallback_base.join("rust-file-manager")
}

/// 取得應用程式主要基底目錄
/// 1. 僅當執行檔同層存在 `portable.flag` 或設定 `RFM_PORTABLE=1`（且目錄可寫）時啟用可攜模式。
/// 2. 其餘情況一律使用標準 OS 使用者目錄 (AppData / config_dir)，防範 Downloads 目錄劫持。
pub fn resolve_app_directory() -> PathBuf {
    let portable_env = std::env::var("RFM_PORTABLE")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()));
    let fallback_base = dirs::data_local_dir()
        .or_else(dirs::config_dir)
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));

    resolve_app_directory_for_exe(exe_dir.as_deref(), portable_env, fallback_base)
}

pub fn resolve_log_directory() -> PathBuf {
    resolve_app_directory().join("logs")
}

/// 驗證設定檔 JSON 結構並在發現異常欄位時回傳診斷警告清單
pub fn diagnose_config_value(val: &Value) -> Vec<String> {
    let mut warnings = Vec::new();
    let cfg = val.get("settings").unwrap_or(val);

    if !cfg.is_object() {
        warnings.push("Root node or settings field is not a valid JSON object".to_string());
        return warnings;
    }

    if let Some(strategy) = cfg.get("conflictStrategy").and_then(|v| v.as_str()) {
        if !["ask", "overwrite", "skip", "rename"].contains(&strategy) {
            warnings.push(format!(
                "Unknown conflictStrategy value \"{}\", falling back to default 'ask'",
                strategy
            ));
        }
    }

    if let Some(font) = cfg.get("fontSettings") {
        if let Some(size) = font.get("fontSizePx").and_then(|v| v.as_u64()) {
            if !(8..=48).contains(&size) {
                warnings.push(format!("fontSizePx ({}) is out of valid range (8-48)", size));
            }
        }
    }

    if let Some(kbs) = cfg.get("keybindings") {
        if !kbs.is_array() {
            warnings.push("Invalid keybindings field format (expected Array)".to_string());
        }
    }

    warnings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_log_level_ordering_and_filtering() {
        assert!(LogLevel::Debug < LogLevel::Info);
        assert!(LogLevel::Info < LogLevel::Warn);
        assert!(LogLevel::Warn < LogLevel::Error);
        assert!(LogLevel::Error < LogLevel::Panic);

        assert_eq!(LogLevel::parse_str("error"), LogLevel::Error);
        assert_eq!(LogLevel::parse_str("info"), LogLevel::Info);
        assert_eq!(LogLevel::parse_str("unknown"), LogLevel::Error);
        assert_eq!(LogLevel::default(), LogLevel::Error);
    }

    #[test]
    fn test_structured_json_logger_and_config_diagnosis() {
        let bad_json = json!({
            "settings": {
                "conflictStrategy": "invalid_mode",
                "fontSettings": { "fontSizePx": 999 },
                "keybindings": "not_an_array"
            }
        });
        let warnings = diagnose_config_value(&bad_json);
        assert_eq!(warnings.len(), 3);
    }

    #[test]
    fn test_is_directory_writable_and_resolve_app_directory() {
        let temp_dir = std::env::temp_dir();
        assert!(is_directory_writable(&temp_dir));

        let non_existent = temp_dir.join("non_existent_rfm_dir_12345");
        assert!(!is_directory_writable(&non_existent));

        let app_dir = resolve_app_directory();
        assert!(!app_dir.as_os_str().is_empty());

        let log_dir = resolve_log_directory();
        assert!(log_dir.ends_with("logs"));
    }

    #[test]
    fn test_explicit_portable_flag_prevents_downloads_hijacking() {
        let exe_dir = std::env::temp_dir().join(format!("rfm_portable_test_{}", uuid::Uuid::new_v4()));
        let fallback_base = std::env::temp_dir().join(format!("rfm_appdata_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&exe_dir).unwrap();

        // 無 portable.flag 時，即使 exe_dir 可寫也應回退至標準 AppData 目錄
        let resolved_default = resolve_app_directory_for_exe(Some(&exe_dir), false, fallback_base.clone());
        assert_eq!(resolved_default, fallback_base.join("rust-file-manager"));

        // 設定 RFM_PORTABLE=1 時啟用可攜模式
        let resolved_env = resolve_app_directory_for_exe(Some(&exe_dir), true, fallback_base.clone());
        assert_eq!(resolved_env, exe_dir);

        // 建立 portable.flag 後啟用可攜模式
        fs::write(exe_dir.join(PORTABLE_FLAG_FILENAME), b"").unwrap();
        let resolved_flag = resolve_app_directory_for_exe(Some(&exe_dir), false, fallback_base.clone());
        assert_eq!(resolved_flag, exe_dir);

        let _ = fs::remove_dir_all(&exe_dir);
    }
}
