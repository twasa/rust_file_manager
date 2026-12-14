use crate::logger::{resolve_app_directory, AppLogger};
use crate::models::normalize_path_str;
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

pub const EXTERNAL_PLUGIN_API_VERSION: u32 = 1;
pub const EXTERNAL_PLUGIN_SCHEME: &str = "rfm-plugin";
pub const DEFAULT_MAX_FILE_SIZE_BYTES: u64 = 50 * 1024 * 1024; // 50 MiB
pub const HARD_MAX_FILE_SIZE_BYTES: u64 = 100 * 1024 * 1024; // 100 MiB
pub const MAX_MANIFEST_BYTES: u64 = 256 * 1024; // 256 KiB

pub const PLUGIN_IFRAME_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost blob:; style-src 'unsafe-inline' rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost blob:; img-src rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost data: blob:; font-src rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost data: blob:; worker-src rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost blob:; connect-src rfm-plugin: http://rfm-plugin.localhost https://rfm-plugin.localhost data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExternalPluginManifest {
    id: String,
    name: String,
    version: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    author: String,
    #[serde(default = "default_category")]
    category: String,
    #[serde(default = "default_api_version")]
    api_version: u32,
    #[serde(default = "default_entry")]
    entry: String,
    #[serde(default)]
    extensions: Vec<String>,
    #[serde(default = "default_enabled")]
    default_enabled: bool,
    #[serde(default)]
    bypass_size_limit: bool,
    #[serde(default)]
    max_file_size_bytes: Option<u64>,
}

fn default_category() -> String {
    "viewer".to_string()
}

fn default_api_version() -> u32 {
    EXTERNAL_PLUGIN_API_VERSION
}

fn default_entry() -> String {
    "index.html".to_string()
}

fn default_enabled() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPluginDescriptor {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub author: String,
    pub category: String,
    pub api_version: u32,
    pub entry: String,
    pub entry_url: String,
    pub extensions: Vec<String>,
    pub default_enabled: bool,
    pub bypass_size_limit: bool,
    pub max_file_size_bytes: u64,
    pub root_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPluginLoadError {
    pub plugin_dir: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPluginScanResult {
    pub plugins_dir: String,
    pub plugins: Vec<ExternalPluginDescriptor>,
    pub errors: Vec<ExternalPluginLoadError>,
}

pub fn resolve_plugins_directory() -> PathBuf {
    if let Ok(custom) = std::env::var("RFM_PLUGINS_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    resolve_app_directory().join("plugins")
}

pub fn is_valid_plugin_id(id: &str) -> bool {
    let trimmed = id.trim();
    if trimmed.len() < 2 || trimmed.len() > 64 {
        return false;
    }
    if trimmed.starts_with("builtin.") {
        return false;
    }
    if trimmed.contains("..") {
        return false;
    }
    let bytes = trimmed.as_bytes();
    if !bytes[0].is_ascii_lowercase() && !bytes[0].is_ascii_digit() {
        return false;
    }
    bytes.iter().all(|b| {
        b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'.' || *b == b'-' || *b == b'_'
    })
}

pub fn normalize_extension(raw: &str) -> Option<String> {
    let cleaned = raw
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches('*')
        .trim_start_matches('.')
        .trim()
        .to_string();
    if cleaned.is_empty() || cleaned.len() > 32 {
        return None;
    }
    let bytes = cleaned.as_bytes();
    if !bytes[0].is_ascii_alphanumeric() {
        return None;
    }
    if !bytes
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || *b == b'.' || *b == b'_' || *b == b'+' || *b == b'-')
    {
        return None;
    }
    Some(cleaned)
}

pub fn validate_relative_entry_path(entry: &str) -> Result<String, String> {
    let trimmed = entry.trim().replace('\\', "/");
    let stripped = trimmed.trim_start_matches("./");
    if stripped.is_empty() || stripped.starts_with('/') || stripped.contains('\0') {
        return Err("Manifest entry must be a relative HTML path inside the plugin directory".to_string());
    }
    let rel = Path::new(stripped);
    for comp in rel.components() {
        match comp {
            Component::Normal(_) => {}
            _ => {
                return Err(format!(
                    "Manifest entry '{}' contains disallowed path segments",
                    entry
                ))
            }
        }
    }
    let lower = stripped.to_ascii_lowercase();
    if !lower.ends_with(".html") && !lower.ends_with(".htm") {
        return Err(format!(
            "Manifest entry '{}' must be an .html or .htm file",
            entry
        ));
    }
    Ok(stripped.to_string())
}

pub fn build_entry_url(plugin_id: &str, entry: &str) -> String {
    let clean_entry = entry.trim_start_matches('/');
    #[cfg(target_os = "windows")]
    {
        format!(
            "http://{}.localhost/{}/{}",
            EXTERNAL_PLUGIN_SCHEME, plugin_id, clean_entry
        )
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!(
            "{}://localhost/{}/{}",
            EXTERNAL_PLUGIN_SCHEME, plugin_id, clean_entry
        )
    }
}

fn percent_decode(input: &str) -> Result<String, String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return Err("Malformed percent-encoding in URI".to_string());
            }
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .map_err(|_| "Invalid UTF-8 in percent-encoding".to_string())?;
            let val = u8::from_str_radix(hex, 16)
                .map_err(|_| "Invalid hex digits in percent-encoding".to_string())?;
            if val == 0 {
                return Err("Null byte disallowed in plugin asset URI".to_string());
            }
            out.push(val);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Invalid UTF-8 in decoded URI".to_string())
}

pub fn resolve_plugin_asset_path(
    canonical_root: &Path,
    raw_rel_path: &str,
) -> Result<PathBuf, String> {
    let decoded = percent_decode(raw_rel_path)?;
    if decoded.contains('\0') || decoded.contains('\\') {
        return Err("Disallowed characters in plugin asset path".to_string());
    }
    let trimmed = decoded.trim_start_matches('/');
    if trimmed.is_empty() {
        return Err("Empty plugin asset path".to_string());
    }

    let rel = Path::new(trimmed);
    for comp in rel.components() {
        match comp {
            Component::Normal(_) => {}
            _ => return Err("Path traversal is not allowed in plugin assets".to_string()),
        }
    }

    let candidate = canonical_root.join(rel);
    let canonical_target = fs::canonicalize(&candidate)
        .map_err(|_| "Requested plugin asset does not exist".to_string())?;

    if !canonical_target.starts_with(canonical_root) {
        return Err("Plugin asset escapes plugin root directory".to_string());
    }
    if !canonical_target.is_file() {
        return Err("Requested plugin asset is not a file".to_string());
    }

    Ok(canonical_target)
}

pub fn mime_type_for_path(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" | "cjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json; charset=utf-8",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

pub fn scan_plugins_directory(
    plugins_dir: &Path,
    logger: Option<&AppLogger>,
) -> (ExternalPluginScanResult, HashMap<String, PathBuf>) {
    let mut plugins = Vec::new();
    let mut errors = Vec::new();
    let mut root_map: HashMap<String, PathBuf> = HashMap::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    if !plugins_dir.exists() || !plugins_dir.is_dir() {
        return (
            ExternalPluginScanResult {
                plugins_dir: normalize_path_str(plugins_dir),
                plugins,
                errors,
            },
            root_map,
        );
    }

    let entries = match fs::read_dir(plugins_dir) {
        Ok(rd) => rd,
        Err(err) => {
            errors.push(ExternalPluginLoadError {
                plugin_dir: normalize_path_str(plugins_dir),
                message: format!("Failed to read plugins directory: {}", err),
            });
            return (
                ExternalPluginScanResult {
                    plugins_dir: normalize_path_str(plugins_dir),
                    plugins,
                    errors,
                },
                root_map,
            );
        }
    };

    let mut subdirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    subdirs.sort();

    for dir in subdirs {
        let dir_label = normalize_path_str(&dir);
        let manifest_path = dir.join("plugin.json");
        if !manifest_path.is_file() {
            continue;
        }

        match load_single_plugin(&dir, &manifest_path) {
            Ok((descriptor, canonical_root)) => {
                if seen_ids.contains(&descriptor.id) {
                    let msg = format!("Duplicate external plugin id '{}'", descriptor.id);
                    if let Some(log) = logger {
                        log.log(
                            "WARN",
                            "backend::external_plugins",
                            "duplicate_plugin_id",
                            &msg,
                            Some(json!({ "pluginDir": dir_label, "pluginId": descriptor.id })),
                        );
                    }
                    errors.push(ExternalPluginLoadError {
                        plugin_dir: dir_label,
                        message: msg,
                    });
                    continue;
                }
                seen_ids.insert(descriptor.id.clone());
                root_map.insert(descriptor.id.clone(), canonical_root);
                plugins.push(descriptor);
            }
            Err(err_msg) => {
                if let Some(log) = logger {
                    log.log(
                        "WARN",
                        "backend::external_plugins",
                        "plugin_manifest_invalid",
                        &err_msg,
                        Some(json!({ "pluginDir": dir_label })),
                    );
                }
                errors.push(ExternalPluginLoadError {
                    plugin_dir: dir_label,
                    message: err_msg,
                });
            }
        }
    }

    (
        ExternalPluginScanResult {
            plugins_dir: normalize_path_str(plugins_dir),
            plugins,
            errors,
        },
        root_map,
    )
}

fn load_single_plugin(
    dir: &Path,
    manifest_path: &Path,
) -> Result<(ExternalPluginDescriptor, PathBuf), String> {
    let meta = fs::metadata(manifest_path)
        .map_err(|e| format!("Failed to read plugin.json metadata: {}", e))?;
    if meta.len() > MAX_MANIFEST_BYTES {
        return Err("plugin.json exceeds 256 KiB safety limit".to_string());
    }

    let raw = fs::read_to_string(manifest_path)
        .map_err(|e| format!("Failed to read plugin.json: {}", e))?;
    let manifest: ExternalPluginManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid plugin.json: {}", e))?;

    let id = manifest.id.trim().to_string();
    if !is_valid_plugin_id(&id) {
        return Err(format!(
            "Invalid plugin id '{}': must be 2-64 lowercase alphanumeric/._- chars and cannot start with 'builtin.'",
            manifest.id
        ));
    }

    let name = manifest.name.trim().to_string();
    if name.is_empty() {
        return Err("Manifest field 'name' must not be empty".to_string());
    }

    let version = manifest.version.trim().to_string();
    if version.is_empty() {
        return Err("Manifest field 'version' must not be empty".to_string());
    }

    if manifest.api_version != EXTERNAL_PLUGIN_API_VERSION {
        return Err(format!(
            "Unsupported plugin apiVersion {} (host supports {})",
            manifest.api_version, EXTERNAL_PLUGIN_API_VERSION
        ));
    }

    let category = match manifest.category.trim().to_ascii_lowercase().as_str() {
        "viewer" | "" => "viewer".to_string(),
        "tool" => "tool".to_string(),
        other => {
            return Err(format!(
                "Unsupported plugin category '{}' (expected 'viewer' or 'tool')",
                other
            ))
        }
    };

    let entry = validate_relative_entry_path(&manifest.entry)?;
    let canonical_root = fs::canonicalize(dir)
        .map_err(|e| format!("Failed to resolve plugin directory: {}", e))?;
    // Verify entry file exists and stays strictly within plugin root
    resolve_plugin_asset_path(&canonical_root, &entry)
        .map_err(|e| format!("Invalid plugin entry '{}': {}", entry, e))?;

    let mut normalized_exts = Vec::new();
    let mut ext_seen = HashSet::new();
    for raw_ext in &manifest.extensions {
        if let Some(norm) = normalize_extension(raw_ext) {
            if ext_seen.insert(norm.clone()) {
                normalized_exts.push(format!(".{}", norm));
            }
        }
    }
    if normalized_exts.is_empty() {
        return Err("Manifest must declare at least one valid extension in 'extensions'".to_string());
    }

    let max_file_size_bytes = manifest
        .max_file_size_bytes
        .unwrap_or(DEFAULT_MAX_FILE_SIZE_BYTES)
        .clamp(1024, HARD_MAX_FILE_SIZE_BYTES);

    let entry_url = build_entry_url(&id, &entry);

    Ok((
        ExternalPluginDescriptor {
            id,
            name,
            version,
            description: manifest.description.trim().to_string(),
            author: manifest.author.trim().to_string(),
            category,
            api_version: manifest.api_version,
            entry,
            entry_url,
            extensions: normalized_exts,
            default_enabled: manifest.default_enabled,
            bypass_size_limit: manifest.bypass_size_limit,
            max_file_size_bytes,
            root_dir: normalize_path_str(&canonical_root),
        },
        canonical_root,
    ))
}

pub struct ExternalPluginManager {
    plugins_dir: PathBuf,
    logger: Arc<AppLogger>,
    state: RwLock<(ExternalPluginScanResult, HashMap<String, PathBuf>)>,
}

impl ExternalPluginManager {
    pub fn new(plugins_dir: PathBuf, logger: Arc<AppLogger>) -> Arc<Self> {
        let initial = scan_plugins_directory(&plugins_dir, Some(&logger));
        Arc::new(Self {
            plugins_dir,
            logger,
            state: RwLock::new(initial),
        })
    }

    pub fn plugins_dir(&self) -> &Path {
        &self.plugins_dir
    }

    pub fn list(&self) -> ExternalPluginScanResult {
        self.state.read().0.clone()
    }

    pub fn reload(&self) -> ExternalPluginScanResult {
        let fresh = scan_plugins_directory(&self.plugins_dir, Some(&self.logger));
        let result = fresh.0.clone();
        let mut guard = self.state.write();
        *guard = fresh;
        result
    }

    pub fn resolve_request_asset(&self, uri_path: &str) -> Result<(Vec<u8>, &'static str, bool), (u16, String)> {
        let path_without_query = uri_path.split('?').next().unwrap_or(uri_path);
        let trimmed = path_without_query.trim_start_matches('/');
        let mut parts = trimmed.splitn(2, '/');
        let plugin_id = parts.next().unwrap_or("");
        let rel_path = parts.next().unwrap_or("");

        if plugin_id.is_empty() || rel_path.is_empty() {
            return Err((400, "Malformed plugin asset URL".to_string()));
        }

        let canonical_root = {
            let guard = self.state.read();
            guard.1.get(plugin_id).cloned()
        }
        .ok_or_else(|| (404, format!("Unknown external plugin '{}'", plugin_id)))?;

        let target = resolve_plugin_asset_path(&canonical_root, rel_path)
            .map_err(|e| (403, e))?;

        let bytes = fs::read(&target)
            .map_err(|e| (500, format!("Failed to read plugin asset: {}", e)))?;
        let mime = mime_type_for_path(&target);
        let is_html = mime.starts_with("text/html");
        Ok((bytes, mime, is_html))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rfm_ext_plugin_{}_{}", label, uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_valid_plugin_discovery_and_asset_serving() {
        let root = create_temp_dir("valid");
        let office_dir = root.join("office-preview");
        fs::create_dir_all(&office_dir).unwrap();
        fs::write(
            office_dir.join("plugin.json"),
            r#"{
                "id": "rfm.preview.office",
                "name": "Office Preview",
                "version": "1.0.0",
                "description": "Preview Office documents",
                "author": "Tester",
                "category": "viewer",
                "apiVersion": 1,
                "entry": "index.html",
                "extensions": [".docx", "XLSX", ".ods", ".docx"]
            }"#,
        )
        .unwrap();
        fs::write(office_dir.join("index.html"), "<html><body>Office</body></html>").unwrap();
        fs::write(office_dir.join("bundle.js"), "console.log('ok');").unwrap();

        let logger = AppLogger::new();
        let manager = ExternalPluginManager::new(root.clone(), logger);
        let scan = manager.list();

        assert!(scan.errors.is_empty(), "unexpected errors: {:?}", scan.errors);
        assert_eq!(scan.plugins.len(), 1);
        let plugin = &scan.plugins[0];
        assert_eq!(plugin.id, "rfm.preview.office");
        assert_eq!(plugin.extensions, vec![".docx", ".xlsx", ".ods"]);
        assert_eq!(plugin.max_file_size_bytes, DEFAULT_MAX_FILE_SIZE_BYTES);

        let (html_bytes, html_mime, is_html) = manager
            .resolve_request_asset("/rfm.preview.office/index.html?v=1")
            .unwrap();
        assert!(is_html);
        assert_eq!(html_mime, "text/html; charset=utf-8");
        assert!(String::from_utf8_lossy(&html_bytes).contains("Office"));

        let (_js_bytes, js_mime, is_js_html) = manager
            .resolve_request_asset("/rfm.preview.office/bundle.js")
            .unwrap();
        assert!(!is_js_html);
        assert_eq!(js_mime, "application/javascript; charset=utf-8");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_rejects_path_traversal_and_percent_encoded_escape() {
        let root = create_temp_dir("traversal");
        fs::write(root.join("secret.txt"), "top-secret").unwrap();
        let plugin_dir = root.join("demo");
        fs::create_dir_all(&plugin_dir).unwrap();
        fs::write(
            plugin_dir.join("plugin.json"),
            r#"{
                "id": "demo.viewer",
                "name": "Demo",
                "version": "1.0.0",
                "extensions": [".demo"]
            }"#,
        )
        .unwrap();
        fs::write(plugin_dir.join("index.html"), "<html></html>").unwrap();

        let logger = AppLogger::new();
        let manager = ExternalPluginManager::new(root.clone(), logger);

        let err1 = manager.resolve_request_asset("/demo.viewer/../secret.txt");
        assert!(err1.is_err());
        assert_eq!(err1.unwrap_err().0, 403);

        let err2 = manager.resolve_request_asset("/demo.viewer/%2e%2e/secret.txt");
        assert!(err2.is_err());
        assert_eq!(err2.unwrap_err().0, 403);

        let err3 = manager.resolve_request_asset("/unknown.plugin/index.html");
        assert!(err3.is_err());
        assert_eq!(err3.unwrap_err().0, 404);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_rejects_builtin_id_prefix_and_bad_api_version() {
        let root = create_temp_dir("invalid_manifests");

        let p1 = root.join("bad-id");
        fs::create_dir_all(&p1).unwrap();
        fs::write(
            p1.join("plugin.json"),
            r#"{"id":"builtin.spoof","name":"Spoof","version":"1.0.0","extensions":[".foo"]}"#,
        )
        .unwrap();
        fs::write(p1.join("index.html"), "<html></html>").unwrap();

        let p2 = root.join("bad-api");
        fs::create_dir_all(&p2).unwrap();
        fs::write(
            p2.join("plugin.json"),
            r#"{"id":"future.plugin","name":"Future","version":"1.0.0","apiVersion":99,"extensions":[".foo"]}"#,
        )
        .unwrap();
        fs::write(p2.join("index.html"), "<html></html>").unwrap();

        let (scan, _) = scan_plugins_directory(&root, None);
        assert!(scan.plugins.is_empty());
        assert_eq!(scan.errors.len(), 2);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_hot_reload_picks_up_newly_added_plugin() {
        let root = create_temp_dir("reload");
        let logger = AppLogger::new();
        let manager = ExternalPluginManager::new(root.clone(), logger);
        assert!(manager.list().plugins.is_empty());

        let new_dir = root.join("added");
        fs::create_dir_all(&new_dir).unwrap();
        fs::write(
            new_dir.join("plugin.json"),
            r#"{"id":"hot.added","name":"Hot Added","version":"0.1.0","extensions":[".docx"]}"#,
        )
        .unwrap();
        fs::write(new_dir.join("index.html"), "<html></html>").unwrap();

        let reloaded = manager.reload();
        assert_eq!(reloaded.plugins.len(), 1);
        assert_eq!(reloaded.plugins[0].id, "hot.added");

        let _ = fs::remove_dir_all(&root);
    }
}
