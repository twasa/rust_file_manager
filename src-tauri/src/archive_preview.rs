use crate::models::{normalize_path_str, DirectoryListing, EntryKind, FileEntry};
use crate::system_ops::validate_archive_relative_path;
use flate2::read::GzDecoder;
use lru::LruCache;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::File;
use std::io::{self, Read};
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;
use zip::ZipArchive;

/// Virtual path separator between an archive file path and an entry path inside it.
pub const ARCHIVE_PATH_SEP: &str = "::";

/// Custom URI scheme used to stream archive entry bytes directly from memory.
pub const ARCHIVE_PREVIEW_SCHEME: &str = "rfm-archive";

pub const ERR_ARCHIVE_PASSWORD_REQUIRED: &str = "ARCHIVE_PASSWORD_REQUIRED";
pub const ERR_ARCHIVE_INVALID_PASSWORD: &str = "ARCHIVE_INVALID_PASSWORD";

pub fn format_archive_password_error(has_password: bool, detail: &str) -> String {
    if has_password {
        format!(
            "{}: Incorrect archive password ({})",
            ERR_ARCHIVE_INVALID_PASSWORD, detail
        )
    } else {
        format!(
            "{}: Archive is password-protected ({})",
            ERR_ARCHIVE_PASSWORD_REQUIRED, detail
        )
    }
}

fn normalize_password(password: Option<&str>) -> Option<&str> {
    password.filter(|p| !p.is_empty())
}

fn is_password_error_message(msg: &str) -> bool {
    let lower = msg.to_ascii_lowercase();
    lower.contains("password")
        || lower.contains("encrypt")
        || lower.contains("missingpassword")
        || lower.contains("badpassword")
        || lower.contains("wrong key")
        || lower.contains("decrypt")
}

/// Parse a virtual archive path (`<archive_path>::<inner_rel_path>`).
/// Returns `Some((archive_path, normalized_inner_dir))` only when the left-hand side is a supported archive format.
pub fn parse_virtual_archive_path(raw_path: &str) -> Option<(String, String)> {
    let idx = raw_path.find(ARCHIVE_PATH_SEP)?;
    let archive_part = raw_path[..idx].trim();
    if archive_part.is_empty() {
        return None;
    }
    ArchiveFormat::from_path(Path::new(archive_part))?;
    let inner = raw_path[idx + ARCHIVE_PATH_SEP.len()..]
        .replace('\\', "/")
        .trim_matches('/')
        .to_string();
    Some((archive_part.to_string(), inner))
}

/// Maximum number of archive entries scanned during image listing (Zip Bomb DoS guard).
pub const MAX_ARCHIVE_SCAN_ENTRIES: usize = 10_000;

/// Default maximum decoded size for a single previewed image inside an archive (20 MiB).
pub const DEFAULT_MAX_ARCHIVE_IMAGE_BYTES: u64 = 20 * 1024 * 1024;

/// Hard ceiling for per-image preview reads even if a caller passes a larger limit (50 MiB).
pub const HARD_MAX_ARCHIVE_IMAGE_BYTES: u64 = 50 * 1024 * 1024;

/// Default maximum decoded size for a single previewed archive entry (100 MiB).
pub const DEFAULT_MAX_ARCHIVE_ENTRY_BYTES: u64 = 100 * 1024 * 1024;
/// Hard ceiling for forced in-memory preview reads (256 MiB).
pub const HARD_MAX_ARCHIVE_ENTRY_BYTES: u64 = 256 * 1024 * 1024;

/// Maximum decoded size for streaming single-entry extraction when opening with system default app (1 GiB).
pub const MAX_OPEN_ARCHIVE_ENTRY_BYTES: u64 = 1024 * 1024 * 1024;

/// In-memory session cache limits for prepared archive preview streams.
pub const ARCHIVE_SESSION_CACHE_MAX_BYTES: u64 = 256 * 1024 * 1024;
pub const ARCHIVE_SESSION_CACHE_MAX_ENTRIES: usize = 32;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ArchiveFormat {
    Zip,
    Tar,
    TarGz,
    SevenZip,
    Rar,
}

impl ArchiveFormat {
    /// Detect supported archive format from filename/extension.
    pub fn from_path(path: &Path) -> Option<Self> {
        let lower = path
            .file_name()
            .map(|n| n.to_string_lossy().to_ascii_lowercase())?;
        if lower.ends_with(".zip") || lower.ends_with(".cbz") {
            Some(ArchiveFormat::Zip)
        } else if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
            Some(ArchiveFormat::TarGz)
        } else if lower.ends_with(".tar") {
            Some(ArchiveFormat::Tar)
        } else if lower.ends_with(".7z") || lower.ends_with(".cb7") {
            Some(ArchiveFormat::SevenZip)
        } else if lower.ends_with(".rar") || lower.ends_with(".cbr") {
            Some(ArchiveFormat::Rar)
        } else {
            None
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            ArchiveFormat::Zip => "zip",
            ArchiveFormat::Tar => "tar",
            ArchiveFormat::TarGz => "tar.gz",
            ArchiveFormat::SevenZip => "7z",
            ArchiveFormat::Rar => "rar",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveImageEntry {
    pub entry_path: String,
    pub name: String,
    pub size: u64,
    pub extension: String,
    pub mime_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveImageListResult {
    pub archive_path: String,
    pub format: String,
    pub total_entries: usize,
    pub images: Vec<ArchiveImageEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveImageData {
    pub archive_path: String,
    pub entry_path: String,
    pub name: String,
    pub mime_type: String,
    pub size: u64,
    pub data_base64: String,
}

/// Map supported image file extensions to their MIME types.
pub fn image_mime_for_extension(ext: &str) -> Option<&'static str> {
    match ext.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

/// Map any archive entry file extension to a safe MIME type for `rfm-archive://` responses.
/// Never serves `text/html` directly as an executable document.
pub fn mime_type_for_archive_extension(ext: &str) -> &'static str {
    if let Some(img_mime) = image_mime_for_extension(ext) {
        return img_mime;
    }
    match ext.to_ascii_lowercase().as_str() {
        "tiff" | "tif" => "image/tiff",
        "pdf" => "application/pdf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "aac" => "audio/aac",
        "m4a" => "audio/mp4",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "avi" => "video/x-msvideo",
        "mov" => "video/quicktime",
        "wmv" => "video/x-ms-wmv",
        "json" => "application/json; charset=utf-8",
        "xml" => "application/xml; charset=utf-8",
        "txt" | "log" | "csv" | "md" | "markdown" | "html" | "htm" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn normalize_entry_path(raw: &str) -> String {
    raw.replace('\\', "/").trim_start_matches("./").to_string()
}

fn is_ignored_metadata_entry(normalized_path: &str) -> bool {
    for seg in normalized_path.split('/') {
        if seg.eq_ignore_ascii_case("__MACOSX") {
            return true;
        }
    }
    let file_name = normalized_path.rsplit('/').next().unwrap_or(normalized_path);
    file_name.starts_with("._")
}

fn build_image_entry(raw_path: &str, size: u64) -> Option<ArchiveImageEntry> {
    let normalized = normalize_entry_path(raw_path);
    if normalized.is_empty() || normalized.ends_with('/') {
        return None;
    }
    if is_ignored_metadata_entry(&normalized) {
        return None;
    }
    // Reject unsafe paths (Zip Slip / absolute paths / reserved names)
    validate_archive_relative_path(&normalized).ok()?;

    let name = normalized.rsplit('/').next()?.to_string();
    let ext = Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    let mime = image_mime_for_extension(&ext)?;

    Some(ArchiveImageEntry {
        entry_path: normalized,
        name,
        size,
        extension: ext,
        mime_type: mime.to_string(),
    })
}

/// Natural case-insensitive alphanumeric comparison so `page2.jpg` sorts before `page10.jpg`.
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    let mut i = 0;
    let mut j = 0;

    while i < ab.len() && j < bb.len() {
        let ca = ab[i];
        let cb = bb[j];
        if ca.is_ascii_digit() && cb.is_ascii_digit() {
            let start_a = i;
            while i < ab.len() && ab[i].is_ascii_digit() {
                i += 1;
            }
            let start_b = j;
            while j < bb.len() && bb[j].is_ascii_digit() {
                j += 1;
            }
            let num_a = &a[start_a..i];
            let num_b = &b[start_b..j];
            let trimmed_a = num_a.trim_start_matches('0');
            let trimmed_b = num_b.trim_start_matches('0');
            let ord = trimmed_a
                .len()
                .cmp(&trimmed_b.len())
                .then_with(|| trimmed_a.cmp(trimmed_b))
                .then_with(|| num_a.len().cmp(&num_b.len()));
            if ord != Ordering::Equal {
                return ord;
            }
        } else {
            let la = ca.to_ascii_lowercase();
            let lb = cb.to_ascii_lowercase();
            if la != lb {
                return la.cmp(&lb);
            }
            i += 1;
            j += 1;
        }
    }

    ab.len().cmp(&bb.len()).then_with(|| a.cmp(b))
}

/// Pure-Rust RFC 4648 Base64 encoder (zero extra crate dependencies).
pub fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if input.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let (chunks, rem) = input.as_chunks::<3>();
    for chunk in chunks {
        let n = ((chunk[0] as u32) << 16) | ((chunk[1] as u32) << 8) | (chunk[2] as u32);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        out.push(TABLE[(n & 0x3F) as usize] as char);
    }
    match rem.len() {
        1 => {
            let n = (rem[0] as u32) << 16;
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push('=');
            out.push('=');
        }
        2 => {
            let n = ((rem[0] as u32) << 16) | ((rem[1] as u32) << 8);
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
            out.push('=');
        }
        _ => {}
    }
    out
}

fn read_bounded_bytes<R: Read + ?Sized>(reader: &mut R, max_bytes: u64) -> Result<Vec<u8>, String> {
    let mut limited = reader.take(max_bytes.saturating_add(1));
    let mut buf = Vec::new();
    limited
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read archive entry data: {}", e))?;
    if buf.len() as u64 > max_bytes {
        return Err(format!(
            "Entry exceeds per-entry preview limit ({} bytes)",
            max_bytes
        ));
    }
    Ok(buf)
}

fn list_zip_images(archive: &Path, max_entries: usize) -> Result<(usize, Vec<ArchiveImageEntry>), String> {
    let file = File::open(archive).map_err(|e| format!("Failed to open zip archive: {}", e))?;
    let mut zip = ZipArchive::new(file)
        .map_err(|e| format!("Failed to parse zip archive: {}", e))?;

    let total_entries = zip.len();
    if total_entries > max_entries {
        return Err(format!(
            "Security block: archive contains too many entries ({} > {})",
            total_entries, max_entries
        ));
    }

    let mut images = Vec::new();
    for i in 0..total_entries {
        let entry = zip
            .by_index_raw(i)
            .map_err(|e| format!("Failed to inspect zip entry #{}: {}", i, e))?;
        if entry.is_dir() {
            continue;
        }
        if let Some(mode) = entry.unix_mode() {
            if (mode & 0o170000) == 0o120000 {
                continue;
            }
        }
        let Ok(raw_name) = entry.name() else {
            continue;
        };
        if let Some(img) = build_image_entry(&raw_name, entry.size()) {
            images.push(img);
        }
    }

    Ok((total_entries, images))
}

fn list_tar_images<R: Read>(
    reader: R,
    max_entries: usize,
) -> Result<(usize, Vec<ArchiveImageEntry>), String> {
    let mut tar = tar::Archive::new(reader);
    let entries = tar
        .entries()
        .map_err(|e| format!("Failed to read tar archive entries: {}", e))?;

    let mut total_entries = 0usize;
    let mut images = Vec::new();

    for entry_res in entries {
        total_entries += 1;
        if total_entries > max_entries {
            return Err(format!(
                "Security block: archive contains too many entries (> {})",
                max_entries
            ));
        }
        let entry = entry_res.map_err(|e| format!("Failed to inspect tar entry: {}", e))?;
        let entry_type = entry.header().entry_type();
        if !matches!(entry_type, tar::EntryType::Regular | tar::EntryType::Continuous) {
            continue;
        }
        let raw_path = entry
            .path()
            .map_err(|e| format!("Failed to decode tar entry path: {}", e))?
            .to_string_lossy()
            .to_string();
        let size = entry.header().size().unwrap_or(0);
        if let Some(img) = build_image_entry(&raw_path, size) {
            images.push(img);
        }
    }

    Ok((total_entries, images))
}

fn list_7z_images(
    archive: &Path,
    max_entries: usize,
    password: Option<&str>,
) -> Result<(usize, Vec<ArchiveImageEntry>), String> {
    let pw = normalize_password(password);
    let sz_pw = match pw {
        Some(p) => sevenz_rust2::Password::from(p),
        None => sevenz_rust2::Password::empty(),
    };
    let reader = sevenz_rust2::ArchiveReader::open(archive, sz_pw).map_err(|e| {
        let msg = e.to_string();
        if is_password_error_message(&msg) {
            format_archive_password_error(pw.is_some(), &msg)
        } else {
            format!("Failed to open 7z archive: {}", msg)
        }
    })?;

    let files = &reader.archive().files;
    let total_entries = files.len();
    if total_entries > max_entries {
        return Err(format!(
            "Security block: archive contains too many entries ({} > {})",
            total_entries, max_entries
        ));
    }

    let mut images = Vec::new();
    for entry in files {
        if entry.is_directory() || !entry.has_stream() {
            continue;
        }
        if let Some(img) = build_image_entry(entry.name(), entry.size()) {
            images.push(img);
        }
    }

    Ok((total_entries, images))
}

fn list_rar_images(
    archive: &Path,
    max_entries: usize,
    password: Option<&str>,
) -> Result<(usize, Vec<ArchiveImageEntry>), String> {
    let pw = normalize_password(password);
    let rar_archive = match pw {
        Some(p) => unrar::Archive::with_password(archive, p),
        None => unrar::Archive::new(archive),
    };
    let open = rar_archive.open_for_listing().map_err(|e| {
        let msg = e.to_string();
        if is_password_error_message(&msg) {
            format_archive_password_error(pw.is_some(), &msg)
        } else {
            format!("Failed to open RAR archive: {}", msg)
        }
    })?;

    let mut total_entries = 0usize;
    let mut images = Vec::new();

    for entry_res in open {
        total_entries += 1;
        if total_entries > max_entries {
            return Err(format!(
                "Security block: archive contains too many entries (> {})",
                max_entries
            ));
        }
        let entry = entry_res.map_err(|e| {
            let msg = e.to_string();
            if is_password_error_message(&msg) {
                format_archive_password_error(pw.is_some(), &msg)
            } else {
                format!("Failed to inspect RAR entry: {}", msg)
            }
        })?;
        if !entry.is_file() {
            continue;
        }
        let raw_path = entry.filename.to_string_lossy().to_string();
        if let Some(img) = build_image_entry(&raw_path, entry.unpacked_size) {
            images.push(img);
        }
    }

    Ok((total_entries, images))
}

struct RawArchiveItem {
    entry_path: String,
    is_dir: bool,
    size: u64,
}

fn sanitize_raw_archive_item(raw_path: &str, is_dir: bool, size: u64) -> Option<RawArchiveItem> {
    let normalized = normalize_entry_path(raw_path);
    let trimmed = normalized.trim_end_matches('/').to_string();
    if trimmed.is_empty() || is_ignored_metadata_entry(&trimmed) {
        return None;
    }
    validate_archive_relative_path(&trimmed).ok()?;
    Some(RawArchiveItem {
        entry_path: trimmed,
        is_dir: is_dir || normalized.ends_with('/'),
        size,
    })
}

fn list_all_archive_items(
    archive: &Path,
    format: ArchiveFormat,
    max_entries: usize,
    password: Option<&str>,
) -> Result<Vec<RawArchiveItem>, String> {
    let mut items = Vec::new();
    match format {
        ArchiveFormat::Zip => {
            let file =
                File::open(archive).map_err(|e| format!("Failed to open zip archive: {}", e))?;
            let mut zip = ZipArchive::new(file)
                .map_err(|e| format!("Failed to parse zip archive: {}", e))?;
            if zip.len() > max_entries {
                return Err(format!(
                    "Security block: archive contains too many entries ({} > {})",
                    zip.len(),
                    max_entries
                ));
            }
            for i in 0..zip.len() {
                let entry = zip
                    .by_index_raw(i)
                    .map_err(|e| format!("Failed to inspect zip entry #{}: {}", i, e))?;
                if let Some(mode) = entry.unix_mode() {
                    if (mode & 0o170000) == 0o120000 {
                        continue;
                    }
                }
                let Ok(raw_name) = entry.name() else {
                    continue;
                };
                if let Some(item) = sanitize_raw_archive_item(&raw_name, entry.is_dir(), entry.size())
                {
                    items.push(item);
                }
            }
        }
        ArchiveFormat::Tar | ArchiveFormat::TarGz => {
            let file =
                File::open(archive).map_err(|e| format!("Failed to open tar archive: {}", e))?;
            let mut count = 0usize;
            let mut collect = |reader: &mut dyn Read| -> Result<(), String> {
                let mut tar = tar::Archive::new(reader);
                let entries = tar
                    .entries()
                    .map_err(|e| format!("Failed to read tar archive entries: {}", e))?;
                for entry_res in entries {
                    count += 1;
                    if count > max_entries {
                        return Err(format!(
                            "Security block: archive contains too many entries (> {})",
                            max_entries
                        ));
                    }
                    let entry =
                        entry_res.map_err(|e| format!("Failed to inspect tar entry: {}", e))?;
                    let et = entry.header().entry_type();
                    let is_dir = matches!(et, tar::EntryType::Directory);
                    let is_file =
                        matches!(et, tar::EntryType::Regular | tar::EntryType::Continuous);
                    if !is_dir && !is_file {
                        continue;
                    }
                    let raw_path = entry
                        .path()
                        .map_err(|e| format!("Failed to decode tar entry path: {}", e))?
                        .to_string_lossy()
                        .to_string();
                    let size = if is_dir {
                        0
                    } else {
                        entry.header().size().unwrap_or(0)
                    };
                    if let Some(item) = sanitize_raw_archive_item(&raw_path, is_dir, size) {
                        items.push(item);
                    }
                }
                Ok(())
            };
            if format == ArchiveFormat::TarGz {
                let mut dec = GzDecoder::new(file);
                collect(&mut dec)?;
            } else {
                let mut f = file;
                collect(&mut f)?;
            }
        }
        ArchiveFormat::SevenZip => {
            let pw = normalize_password(password);
            let sz_pw = match pw {
                Some(p) => sevenz_rust2::Password::from(p),
                None => sevenz_rust2::Password::empty(),
            };
            let reader = sevenz_rust2::ArchiveReader::open(archive, sz_pw).map_err(|e| {
                let msg = e.to_string();
                if is_password_error_message(&msg) {
                    format_archive_password_error(pw.is_some(), &msg)
                } else {
                    format!("Failed to open 7z archive: {}", msg)
                }
            })?;
            let files = &reader.archive().files;
            if files.len() > max_entries {
                return Err(format!(
                    "Security block: archive contains too many entries ({} > {})",
                    files.len(),
                    max_entries
                ));
            }
            for entry in files {
                let is_dir = entry.is_directory() || !entry.has_stream();
                let size = if is_dir { 0 } else { entry.size() };
                if let Some(item) = sanitize_raw_archive_item(entry.name(), is_dir, size) {
                    items.push(item);
                }
            }
        }
        ArchiveFormat::Rar => {
            let pw = normalize_password(password);
            let rar_archive = match pw {
                Some(p) => unrar::Archive::with_password(archive, p),
                None => unrar::Archive::new(archive),
            };
            let open = rar_archive.open_for_listing().map_err(|e| {
                let msg = e.to_string();
                if is_password_error_message(&msg) {
                    format_archive_password_error(pw.is_some(), &msg)
                } else {
                    format!("Failed to open RAR archive: {}", msg)
                }
            })?;
            let mut count = 0usize;
            for entry_res in open {
                count += 1;
                if count > max_entries {
                    return Err(format!(
                        "Security block: archive contains too many entries (> {})",
                        max_entries
                    ));
                }
                let entry = entry_res.map_err(|e| {
                    let msg = e.to_string();
                    if is_password_error_message(&msg) {
                        format_archive_password_error(pw.is_some(), &msg)
                    } else {
                        format!("Failed to inspect RAR entry: {}", msg)
                    }
                })?;
                let is_dir = entry.is_directory();
                let is_file = entry.is_file();
                if !is_dir && !is_file {
                    continue;
                }
                let raw_path = entry.filename.to_string_lossy().to_string();
                let size = if is_dir { 0 } else { entry.unpacked_size };
                if let Some(item) = sanitize_raw_archive_item(&raw_path, is_dir, size) {
                    items.push(item);
                }
            }
        }
    }
    Ok(items)
}

/// Read immediate children of a virtual directory inside an archive (`<archive>::<inner_dir>`).
pub fn read_archive_directory(
    archive_path: &str,
    inner_dir: &str,
) -> Result<DirectoryListing, String> {
    read_archive_directory_with_password(archive_path, inner_dir, None)
}

pub fn read_archive_directory_with_password(
    archive_path: &str,
    inner_dir: &str,
    password: Option<&str>,
) -> Result<DirectoryListing, String> {
    let start = Instant::now();
    let archive = Path::new(archive_path);
    if !archive.is_file() {
        return Err(format!("Archive file does not exist: {}", archive_path));
    }
    let format = ArchiveFormat::from_path(archive).ok_or_else(|| {
        "Unsupported archive format (supported: .zip, .cbz, .7z, .cb7, .rar, .cbr, .tar, .tar.gz, .tgz)"
            .to_string()
    })?;

    let norm_archive = normalize_path_str(archive);
    let clean_inner = inner_dir.replace('\\', "/").trim_matches('/').to_string();
    let prefix = if clean_inner.is_empty() {
        String::new()
    } else {
        format!("{}/", clean_inner)
    };

    let items = list_all_archive_items(archive, format, MAX_ARCHIVE_SCAN_ENTRIES, password)?;

    let mut child_dirs: BTreeSet<String> = BTreeSet::new();
    let mut child_files: BTreeMap<String, (String, u64)> = BTreeMap::new();

    for item in items {
        if !item.entry_path.starts_with(&prefix) {
            continue;
        }
        let rest = &item.entry_path[prefix.len()..];
        if rest.is_empty() {
            continue;
        }
        if let Some(slash_idx) = rest.find('/') {
            let dir_name = &rest[..slash_idx];
            if !dir_name.is_empty() {
                child_dirs.insert(dir_name.to_string());
            }
        } else if item.is_dir {
            child_dirs.insert(rest.to_string());
        } else {
            child_files.insert(rest.to_string(), (item.entry_path, item.size));
        }
    }

    let archive_mtime_ms = std::fs::metadata(archive)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|st| st.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let mut dir_entries: Vec<FileEntry> = child_dirs
        .into_iter()
        .map(|dir_name| {
            let dir_inner = if clean_inner.is_empty() {
                dir_name.clone()
            } else {
                format!("{}/{}", clean_inner, dir_name)
            };
            FileEntry {
                is_hidden: dir_name.starts_with('.'),
                name: dir_name,
                path: format!("{}{}{}", norm_archive, ARCHIVE_PATH_SEP, dir_inner),
                is_dir: true,
                is_symlink: false,
                is_readonly: true,
                size: 0,
                modified_ms: archive_mtime_ms,
                created_ms: archive_mtime_ms,
                extension: String::new(),
                kind: EntryKind::Directory,
            }
        })
        .collect();
    dir_entries.sort_by(|a, b| natural_cmp(&a.name, &b.name));

    let mut total_size = 0u64;
    let mut file_entries: Vec<FileEntry> = child_files
        .into_iter()
        .map(|(file_name, (full_inner, size))| {
            total_size = total_size.saturating_add(size);
            let ext = Path::new(&file_name)
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let kind = EntryKind::from_extension(&ext, false, false);
            FileEntry {
                is_hidden: file_name.starts_with('.'),
                name: file_name,
                path: format!("{}{}{}", norm_archive, ARCHIVE_PATH_SEP, full_inner),
                is_dir: false,
                is_symlink: false,
                is_readonly: true,
                size,
                modified_ms: archive_mtime_ms,
                created_ms: archive_mtime_ms,
                extension: ext,
                kind,
            }
        })
        .collect();
    file_entries.sort_by(|a, b| natural_cmp(&a.name, &b.name));

    let total_dirs = dir_entries.len();
    let total_files = file_entries.len();
    let mut entries = dir_entries;
    entries.extend(file_entries);

    let parent_path = if clean_inner.is_empty() {
        archive.parent().map(normalize_path_str)
    } else if let Some(last_slash) = clean_inner.rfind('/') {
        Some(format!(
            "{}{}{}",
            norm_archive,
            ARCHIVE_PATH_SEP,
            &clean_inner[..last_slash]
        ))
    } else {
        Some(format!("{}{}", norm_archive, ARCHIVE_PATH_SEP))
    };

    Ok(DirectoryListing {
        path: format!("{}{}{}", norm_archive, ARCHIVE_PATH_SEP, clean_inner),
        parent_path,
        entries,
        total_files,
        total_dirs,
        total_size,
        from_cache: false,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

/// List all previewable image entries inside a supported archive without extracting to disk.
pub fn list_archive_images(archive_path: &str) -> Result<ArchiveImageListResult, String> {
    list_archive_images_with_password(archive_path, None)
}

pub fn list_archive_images_with_password(
    archive_path: &str,
    password: Option<&str>,
) -> Result<ArchiveImageListResult, String> {
    list_archive_images_with_limit(archive_path, MAX_ARCHIVE_SCAN_ENTRIES, password)
}

pub fn list_archive_images_with_limit(
    archive_path: &str,
    max_entries: usize,
    password: Option<&str>,
) -> Result<ArchiveImageListResult, String> {
    let archive = Path::new(archive_path);
    if !archive.is_file() {
        return Err("Archive file does not exist".to_string());
    }
    let format = ArchiveFormat::from_path(archive).ok_or_else(|| {
        "Unsupported archive format (supported: .zip, .cbz, .7z, .cb7, .rar, .cbr, .tar, .tar.gz, .tgz)"
            .to_string()
    })?;

    let (total_entries, mut images) = match format {
        ArchiveFormat::Zip => list_zip_images(archive, max_entries)?,
        ArchiveFormat::Tar => {
            let file =
                File::open(archive).map_err(|e| format!("Failed to open tar archive: {}", e))?;
            list_tar_images(file, max_entries)?
        }
        ArchiveFormat::TarGz => {
            let file = File::open(archive)
                .map_err(|e| format!("Failed to open tar.gz archive: {}", e))?;
            list_tar_images(GzDecoder::new(file), max_entries)?
        }
        ArchiveFormat::SevenZip => list_7z_images(archive, max_entries, password)?,
        ArchiveFormat::Rar => list_rar_images(archive, max_entries, password)?,
    };

    images.sort_by(|a, b| natural_cmp(&a.entry_path, &b.entry_path));

    Ok(ArchiveImageListResult {
        archive_path: normalize_path_str(archive),
        format: format.as_str().to_string(),
        total_entries,
        images,
    })
}

fn read_zip_entry_bytes(
    archive: &Path,
    target_normalized: &str,
    max_bytes: u64,
    password: Option<&str>,
) -> Result<Vec<u8>, String> {
    let file = File::open(archive).map_err(|e| format!("Failed to open zip archive: {}", e))?;
    let mut zip = ZipArchive::new(file)
        .map_err(|e| format!("Failed to parse zip archive: {}", e))?;
    let pw = normalize_password(password);

    let mut matched: Option<(usize, bool, u64)> = None;
    for i in 0..zip.len() {
        let raw = zip
            .by_index_raw(i)
            .map_err(|e| format!("Failed to inspect zip entry: {}", e))?;
        if raw.is_dir() {
            continue;
        }
        if let Some(mode) = raw.unix_mode() {
            if (mode & 0o170000) == 0o120000 {
                continue;
            }
        }
        let Ok(raw_name) = raw.name() else {
            continue;
        };
        if normalize_entry_path(&raw_name) == target_normalized {
            matched = Some((i, raw.encrypted(), raw.size()));
            break;
        }
    }

    let Some((idx, is_encrypted, declared_size)) = matched else {
        return Err(format!(
            "Entry not found in archive: {}",
            target_normalized
        ));
    };

    if declared_size > max_bytes {
        return Err(format!(
            "Entry exceeds per-entry preview limit ({} > {} bytes)",
            declared_size, max_bytes
        ));
    }

    if is_encrypted {
        let Some(pass) = pw else {
            return Err(format_archive_password_error(false, "ZIP entry is encrypted"));
        };
        let mut entry = zip.by_index_decrypt(idx, pass.as_bytes()).map_err(|e| {
            let msg = e.to_string();
            if matches!(e, zip::result::ZipError::InvalidPassword)
                || is_password_error_message(&msg)
            {
                format_archive_password_error(true, &msg)
            } else {
                format!("Failed to decrypt zip entry: {}", msg)
            }
        })?;
        read_bounded_bytes(&mut entry, max_bytes).map_err(|e| {
            let lower = e.to_ascii_lowercase();
            if lower.contains("crc")
                || lower.contains("invalid")
                || lower.contains("corrupt")
                || is_password_error_message(&e)
            {
                format_archive_password_error(true, &e)
            } else {
                e
            }
        })
    } else {
        let mut entry = zip
            .by_index(idx)
            .map_err(|e| format!("Failed to read zip entry: {}", e))?;
        read_bounded_bytes(&mut entry, max_bytes)
    }
}

fn read_tar_entry_bytes<R: Read>(
    reader: R,
    target_normalized: &str,
    max_bytes: u64,
) -> Result<Vec<u8>, String> {
    let mut tar = tar::Archive::new(reader);
    let entries = tar
        .entries()
        .map_err(|e| format!("Failed to read tar archive entries: {}", e))?;

    for entry_res in entries {
        let mut entry = entry_res.map_err(|e| format!("Failed to inspect tar entry: {}", e))?;
        let entry_type = entry.header().entry_type();
        if !matches!(entry_type, tar::EntryType::Regular | tar::EntryType::Continuous) {
            continue;
        }
        let raw_path = entry
            .path()
            .map_err(|e| format!("Failed to decode tar entry path: {}", e))?
            .to_string_lossy()
            .to_string();
        if normalize_entry_path(&raw_path) == target_normalized {
            let declared_size = entry.header().size().unwrap_or(0);
            if declared_size > max_bytes {
                return Err(format!(
                    "Entry exceeds per-entry preview limit ({} > {} bytes)",
                    declared_size, max_bytes
                ));
            }
            return read_bounded_bytes(&mut entry, max_bytes);
        }
    }

    Err(format!(
        "Entry not found in archive: {}",
        target_normalized
    ))
}

fn read_7z_entry_bytes(
    archive: &Path,
    target_normalized: &str,
    max_bytes: u64,
    password: Option<&str>,
) -> Result<Vec<u8>, String> {
    let pw = normalize_password(password);
    let sz_pw = match pw {
        Some(p) => sevenz_rust2::Password::from(p),
        None => sevenz_rust2::Password::empty(),
    };
    let mut reader = sevenz_rust2::ArchiveReader::open(archive, sz_pw).map_err(|e| {
        let msg = e.to_string();
        if is_password_error_message(&msg) {
            format_archive_password_error(pw.is_some(), &msg)
        } else {
            format!("Failed to open 7z archive: {}", msg)
        }
    })?;

    let matched_meta = reader
        .archive()
        .files
        .iter()
        .find(|e| {
            !e.is_directory()
                && e.has_stream()
                && normalize_entry_path(e.name()) == target_normalized
        })
        .map(|e| e.size());

    let Some(declared_size) = matched_meta else {
        return Err(format!(
            "Entry not found in archive: {}",
            target_normalized
        ));
    };

    if declared_size > max_bytes {
        return Err(format!(
            "Entry exceeds per-entry preview limit ({} > {} bytes)",
            declared_size, max_bytes
        ));
    }

    let mut extracted: Option<Result<Vec<u8>, String>> = None;
    let iter_res = reader.for_each_entries(|entry, content_reader| {
        if !entry.is_directory()
            && entry.has_stream()
            && normalize_entry_path(entry.name()) == target_normalized
        {
            extracted = Some(read_bounded_bytes(&mut *content_reader, max_bytes));
            return Ok(false);
        }
        Ok(true)
    });

    if let Some(res) = extracted {
        return res.map_err(|e| {
            if is_password_error_message(&e) || e.to_ascii_lowercase().contains("crc") {
                format_archive_password_error(pw.is_some(), &e)
            } else {
                e
            }
        });
    }

    if let Err(e) = iter_res {
        let msg = e.to_string();
        if is_password_error_message(&msg) || msg.to_ascii_lowercase().contains("crc") {
            return Err(format_archive_password_error(pw.is_some(), &msg));
        }
        return Err(format!("Failed to read 7z entry: {}", msg));
    }

    Err(format!(
        "Entry not found in archive: {}",
        target_normalized
    ))
}

fn read_rar_entry_bytes(
    archive: &Path,
    target_normalized: &str,
    max_bytes: u64,
    password: Option<&str>,
) -> Result<Vec<u8>, String> {
    let pw = normalize_password(password);
    let rar_archive = match pw {
        Some(p) => unrar::Archive::with_password(archive, p),
        None => unrar::Archive::new(archive),
    };
    let mut open = rar_archive.open_for_processing().map_err(|e| {
        let msg = e.to_string();
        if is_password_error_message(&msg) {
            format_archive_password_error(pw.is_some(), &msg)
        } else {
            format!("Failed to open RAR archive: {}", msg)
        }
    })?;

    while let Some(header) = open.read_header().map_err(|e| {
        let msg = e.to_string();
        if is_password_error_message(&msg) {
            format_archive_password_error(pw.is_some(), &msg)
        } else {
            format!("Failed to read RAR entry header: {}", msg)
        }
    })? {
        let entry = header.entry();
        if entry.is_file() {
            let raw_path = entry.filename.to_string_lossy().to_string();
            if normalize_entry_path(&raw_path) == target_normalized {
                let is_encrypted = entry.is_encrypted();
                if is_encrypted && pw.is_none() {
                    return Err(format_archive_password_error(false, "RAR entry is encrypted"));
                }
                if entry.unpacked_size > max_bytes {
                    return Err(format!(
                        "Entry exceeds per-entry preview limit ({} > {} bytes)",
                        entry.unpacked_size, max_bytes
                    ));
                }
                let (data, _next) = header.read().map_err(|e| {
                    let msg = e.to_string();
                    if is_encrypted || is_password_error_message(&msg) {
                        format_archive_password_error(pw.is_some(), &msg)
                    } else {
                        format!("Failed to read RAR entry data: {}", msg)
                    }
                })?;
                if data.len() as u64 > max_bytes {
                    return Err(format!(
                        "Entry exceeds per-entry preview limit ({} bytes)",
                        max_bytes
                    ));
                }
                return Ok(data);
            }
        }
        open = header
            .skip()
            .map_err(|e| format!("Failed to advance RAR archive stream: {}", e))?;
    }

    Err(format!(
        "Entry not found in archive: {}",
        target_normalized
    ))
}

#[derive(Debug, Clone)]
pub struct ArchiveEntryBytes {
    pub archive_path: String,
    pub entry_path: String,
    pub name: String,
    pub mime_type: String,
    pub size: u64,
    pub bytes: Vec<u8>,
}

/// Read any supported file entry from a supported archive into memory (bounded, zero disk extraction).
pub fn read_archive_entry_bytes(
    archive_path: &str,
    entry_path: &str,
    max_bytes: Option<u64>,
    password: Option<&str>,
) -> Result<ArchiveEntryBytes, String> {
    let archive = Path::new(archive_path);
    if !archive.is_file() {
        return Err("Archive file does not exist".to_string());
    }
    let format = ArchiveFormat::from_path(archive).ok_or_else(|| {
        "Unsupported archive format (supported: .zip, .cbz, .7z, .cb7, .rar, .cbr, .tar, .tar.gz, .tgz)"
            .to_string()
    })?;

    let normalized_target = normalize_entry_path(entry_path);
    validate_archive_relative_path(&normalized_target)?;

    let name = normalized_target
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Invalid archive entry path".to_string())?
        .to_string();
    let ext = Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = mime_type_for_archive_extension(&ext);

    let limit = max_bytes
        .unwrap_or(DEFAULT_MAX_ARCHIVE_ENTRY_BYTES)
        .clamp(1, HARD_MAX_ARCHIVE_ENTRY_BYTES);

    let bytes = match format {
        ArchiveFormat::Zip => read_zip_entry_bytes(archive, &normalized_target, limit, password)?,
        ArchiveFormat::Tar => {
            let file =
                File::open(archive).map_err(|e| format!("Failed to open tar archive: {}", e))?;
            read_tar_entry_bytes(file, &normalized_target, limit)?
        }
        ArchiveFormat::TarGz => {
            let file = File::open(archive)
                .map_err(|e| format!("Failed to open tar.gz archive: {}", e))?;
            read_tar_entry_bytes(GzDecoder::new(file), &normalized_target, limit)?
        }
        ArchiveFormat::SevenZip => read_7z_entry_bytes(archive, &normalized_target, limit, password)?,
        ArchiveFormat::Rar => read_rar_entry_bytes(archive, &normalized_target, limit, password)?,
    };

    let size = bytes.len() as u64;
    Ok(ArchiveEntryBytes {
        archive_path: normalize_path_str(archive),
        entry_path: normalized_target,
        name,
        mime_type: mime.to_string(),
        size,
        bytes,
    })
}

/// Read a single image entry from a supported archive into memory (bounded) and return base64 payload.
pub fn read_archive_image(
    archive_path: &str,
    entry_path: &str,
    max_bytes: Option<u64>,
) -> Result<ArchiveImageData, String> {
    read_archive_image_with_password(archive_path, entry_path, max_bytes, None)
}

pub fn read_archive_image_with_password(
    archive_path: &str,
    entry_path: &str,
    max_bytes: Option<u64>,
    password: Option<&str>,
) -> Result<ArchiveImageData, String> {
    let normalized_target = normalize_entry_path(entry_path);
    validate_archive_relative_path(&normalized_target)?;
    let name = normalized_target
        .rsplit('/')
        .next()
        .ok_or_else(|| "Invalid archive image entry path".to_string())?;
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| "Archive entry is not a supported image format".to_string())?;
    let mime = image_mime_for_extension(&ext)
        .ok_or_else(|| format!("Unsupported image extension: .{}", ext))?;

    let limit = max_bytes
        .unwrap_or(DEFAULT_MAX_ARCHIVE_IMAGE_BYTES)
        .clamp(1, HARD_MAX_ARCHIVE_IMAGE_BYTES);
    let entry = read_archive_entry_bytes(archive_path, &normalized_target, Some(limit), password)?;

    Ok(ArchiveImageData {
        archive_path: entry.archive_path,
        entry_path: entry.entry_path,
        name: entry.name,
        mime_type: mime.to_string(),
        size: entry.size,
        data_base64: encode_base64(&entry.bytes),
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PreparedArchivePreview {
    pub token: String,
    pub url: String,
    pub mime_type: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ArchiveHttpResponse {
    pub status: u16,
    pub content_type: String,
    pub content_length: usize,
    pub content_range: Option<String>,
    pub accept_ranges: bool,
    pub body: Vec<u8>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParsedByteRange {
    NotBytes,
    Satisfiable(usize, usize),
    Unsatisfiable,
}

pub fn build_archive_preview_url(token: &str) -> String {
    let clean = token.trim_start_matches('/');
    #[cfg(target_os = "windows")]
    {
        format!("http://{}.localhost/{}", ARCHIVE_PREVIEW_SCHEME, clean)
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!("{}://localhost/{}", ARCHIVE_PREVIEW_SCHEME, clean)
    }
}

/// Parse an HTTP `Range: bytes=...` header (single byte range only).
pub fn parse_single_byte_range(
    range_header: &str,
    total_len: usize,
) -> ParsedByteRange {
    let trimmed = range_header.trim();
    if trimmed.len() < 6 || !trimmed[..6].eq_ignore_ascii_case("bytes=") {
        return ParsedByteRange::NotBytes;
    }
    let spec = trimmed[6..].trim();
    if spec.is_empty() || spec.contains(',') {
        return ParsedByteRange::Unsatisfiable;
    }
    let Some((start_str, end_str)) = spec.split_once('-') else {
        return ParsedByteRange::Unsatisfiable;
    };
    if end_str.contains('-') || total_len == 0 {
        return ParsedByteRange::Unsatisfiable;
    }

    let start_trim = start_str.trim();
    let end_trim = end_str.trim();

    if start_trim.is_empty() {
        let Ok(suffix) = end_trim.parse::<usize>() else {
            return ParsedByteRange::Unsatisfiable;
        };
        if suffix == 0 {
            return ParsedByteRange::Unsatisfiable;
        }
        let len = suffix.min(total_len);
        let start = total_len - len;
        return ParsedByteRange::Satisfiable(start, total_len - 1);
    }

    let Ok(start) = start_trim.parse::<usize>() else {
        return ParsedByteRange::Unsatisfiable;
    };
    if start >= total_len {
        return ParsedByteRange::Unsatisfiable;
    }
    if end_trim.is_empty() {
        return ParsedByteRange::Satisfiable(start, total_len - 1);
    }
    let Ok(end) = end_trim.parse::<usize>() else {
        return ParsedByteRange::Unsatisfiable;
    };
    if end < start {
        return ParsedByteRange::Unsatisfiable;
    }
    ParsedByteRange::Satisfiable(start, end.min(total_len - 1))
}

#[derive(Debug, Clone)]
pub struct CachedArchiveEntry {
    pub cache_key: String,
    pub mime_type: String,
    pub size: u64,
    pub bytes: Vec<u8>,
}

struct SessionCacheInner {
    entries: LruCache<String, Arc<CachedArchiveEntry>>,
    key_to_token: HashMap<String, String>,
    verified_passwords: HashMap<String, String>,
    total_bytes: u64,
}

pub struct ArchivePreviewSessionStore {
    max_entries: usize,
    max_total_bytes: u64,
    inner: Mutex<SessionCacheInner>,
}

fn normalize_archive_key(archive_path: &Path) -> String {
    let norm = normalize_path_str(archive_path);
    #[cfg(target_os = "windows")]
    {
        norm.to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        norm
    }
}

impl ArchivePreviewSessionStore {
    pub fn new() -> Arc<Self> {
        Self::with_limits(
            ARCHIVE_SESSION_CACHE_MAX_ENTRIES,
            ARCHIVE_SESSION_CACHE_MAX_BYTES,
        )
    }

    pub fn with_limits(max_entries: usize, max_total_bytes: u64) -> Arc<Self> {
        let cap = NonZeroUsize::new(max_entries.max(1)).unwrap();
        Arc::new(Self {
            max_entries: max_entries.max(1),
            max_total_bytes: max_total_bytes.max(1),
            inner: Mutex::new(SessionCacheInner {
                entries: LruCache::new(cap),
                key_to_token: HashMap::new(),
                verified_passwords: HashMap::new(),
                total_bytes: 0,
            }),
        })
    }

    pub fn remember_password(&self, archive_path: &str, password: Option<&str>) {
        let Some(pw) = normalize_password(password) else {
            return;
        };
        let key = normalize_archive_key(Path::new(archive_path));
        let mut guard = self.inner.lock();
        guard.verified_passwords.insert(key, pw.to_string());
    }

    pub fn resolve_password(&self, archive_path: &str, explicit: Option<&str>) -> Option<String> {
        if let Some(pw) = normalize_password(explicit) {
            return Some(pw.to_string());
        }
        let key = normalize_archive_key(Path::new(archive_path));
        let guard = self.inner.lock();
        guard.verified_passwords.get(&key).cloned()
    }

    fn compute_cache_key(
        archive_path: &Path,
        normalized_entry: &str,
        limit: u64,
        password: Option<&str>,
    ) -> String {
        let norm_archive = normalize_path_str(archive_path);
        let mtime_ns = std::fs::metadata(archive_path)
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|st| st.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let mut hasher = Sha256::new();
        hasher.update(norm_archive.as_bytes());
        hasher.update(b"\0");
        hasher.update(normalized_entry.as_bytes());
        hasher.update(b"\0");
        hasher.update(limit.to_le_bytes());
        hasher.update(b"\0");
        hasher.update(mtime_ns.to_le_bytes());
        hasher.update(b"\0");
        hasher.update(normalize_password(password).unwrap_or("").as_bytes());
        let digest = hasher.finalize();
        let mut hex = String::with_capacity(digest.len() * 2);
        for b in digest {
            use std::fmt::Write;
            let _ = write!(&mut hex, "{:02x}", b);
        }
        hex
    }

    pub fn get_or_read_entry(
        &self,
        archive_path: &str,
        entry_path: &str,
        max_bytes: Option<u64>,
        password: Option<&str>,
    ) -> Result<(String, Arc<CachedArchiveEntry>), String> {
        let archive = Path::new(archive_path);
        if !archive.is_file() {
            return Err("Archive file does not exist".to_string());
        }
        let normalized_target = normalize_entry_path(entry_path);
        validate_archive_relative_path(&normalized_target)?;
        let limit = max_bytes
            .unwrap_or(DEFAULT_MAX_ARCHIVE_ENTRY_BYTES)
            .clamp(1, HARD_MAX_ARCHIVE_ENTRY_BYTES);
        let effective_pw = self.resolve_password(archive_path, password);
        let cache_key = Self::compute_cache_key(
            archive,
            &normalized_target,
            limit,
            effective_pw.as_deref(),
        );

        {
            let mut guard = self.inner.lock();
            if let Some(existing_token) = guard.key_to_token.get(&cache_key).cloned() {
                if let Some(entry) = guard.entries.get(&existing_token).cloned() {
                    return Ok((existing_token, entry));
                }
                guard.key_to_token.remove(&cache_key);
            }
        }

        // Decompress outside the cache mutex so concurrent requests are not blocked.
        let decoded = read_archive_entry_bytes(
            archive_path,
            &normalized_target,
            Some(limit),
            effective_pw.as_deref(),
        )?;
        self.remember_password(archive_path, effective_pw.as_deref());
        let entry_arc = Arc::new(CachedArchiveEntry {
            cache_key: cache_key.clone(),
            mime_type: decoded.mime_type,
            size: decoded.size,
            bytes: decoded.bytes,
        });
        let token = uuid::Uuid::new_v4().to_string();

        if entry_arc.size > self.max_total_bytes {
            return Err(format!(
                "Entry exceeds session cache capacity ({} > {} bytes)",
                entry_arc.size, self.max_total_bytes
            ));
        }

        let mut guard = self.inner.lock();
        if let Some(existing_token) = guard.key_to_token.get(&cache_key).cloned() {
            if let Some(existing_entry) = guard.entries.get(&existing_token).cloned() {
                return Ok((existing_token, existing_entry));
            }
            guard.key_to_token.remove(&cache_key);
        }

        while guard.entries.len() >= self.max_entries
            || guard.total_bytes.saturating_add(entry_arc.size) > self.max_total_bytes
        {
            if let Some((_evicted_token, evicted_entry)) = guard.entries.pop_lru() {
                guard.key_to_token.remove(&evicted_entry.cache_key);
                guard.total_bytes = guard.total_bytes.saturating_sub(evicted_entry.size);
            } else {
                break;
            }
        }

        guard.total_bytes = guard.total_bytes.saturating_add(entry_arc.size);
        guard.key_to_token.insert(cache_key, token.clone());
        guard.entries.put(token.clone(), Arc::clone(&entry_arc));

        Ok((token, entry_arc))
    }

    pub fn prepare_entry(
        &self,
        archive_path: &str,
        entry_path: &str,
        max_bytes: Option<u64>,
        password: Option<&str>,
    ) -> Result<PreparedArchivePreview, String> {
        let (token, entry) =
            self.get_or_read_entry(archive_path, entry_path, max_bytes, password)?;
        Ok(PreparedArchivePreview {
            url: build_archive_preview_url(&token),
            token,
            mime_type: entry.mime_type.clone(),
            size: entry.size,
        })
    }

    pub fn resolve_http_request(
        &self,
        uri_path: &str,
        range_header: Option<&str>,
        is_head: bool,
    ) -> ArchiveHttpResponse {
        let path_without_query = uri_path.split('?').next().unwrap_or(uri_path);
        let token = path_without_query.trim_start_matches('/');
        if token.is_empty()
            || token.len() > 64
            || !token
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            let body = b"Malformed archive preview token".to_vec();
            return ArchiveHttpResponse {
                status: 400,
                content_type: "text/plain; charset=utf-8".to_string(),
                content_length: body.len(),
                content_range: None,
                accept_ranges: false,
                body,
            };
        }

        let entry = {
            let mut guard = self.inner.lock();
            guard.entries.get(token).cloned()
        };

        let Some(entry) = entry else {
            let body = b"Archive preview session not found or evicted".to_vec();
            return ArchiveHttpResponse {
                status: 404,
                content_type: "text/plain; charset=utf-8".to_string(),
                content_length: body.len(),
                content_range: None,
                accept_ranges: false,
                body,
            };
        };

        let total = entry.bytes.len();
        if let Some(raw_range) = range_header {
            match parse_single_byte_range(raw_range, total) {
                ParsedByteRange::Satisfiable(start, end) => {
                    let slice_len = end - start + 1;
                    let body = if is_head {
                        Vec::new()
                    } else {
                        entry.bytes[start..=end].to_vec()
                    };
                    return ArchiveHttpResponse {
                        status: 206,
                        content_type: entry.mime_type.clone(),
                        content_length: slice_len,
                        content_range: Some(format!("bytes {}-{}/{}", start, end, total)),
                        accept_ranges: true,
                        body,
                    };
                }
                ParsedByteRange::Unsatisfiable => {
                    return ArchiveHttpResponse {
                        status: 416,
                        content_type: "text/plain; charset=utf-8".to_string(),
                        content_length: 0,
                        content_range: Some(format!("bytes */{}", total)),
                        accept_ranges: true,
                        body: Vec::new(),
                    };
                }
                ParsedByteRange::NotBytes => {}
            }
        }

        let body = if is_head {
            Vec::new()
        } else {
            entry.bytes.clone()
        };
        ArchiveHttpResponse {
            status: 200,
            content_type: entry.mime_type.clone(),
            content_length: total,
            content_range: None,
            accept_ranges: true,
            body,
        }
    }

    pub fn clear(&self) {
        let mut guard = self.inner.lock();
        guard.entries.clear();
        guard.key_to_token.clear();
        guard.verified_passwords.clear();
        guard.total_bytes = 0;
    }
}

pub fn archive_open_temp_root() -> PathBuf {
    std::env::temp_dir().join("rfm-archive-open")
}

pub fn cleanup_stale_archive_open_temp_dir() {
    let _ = std::fs::remove_dir_all(archive_open_temp_root());
}

fn copy_bounded_to_file<R: Read + ?Sized>(
    reader: &mut R,
    out_path: &Path,
    max_bytes: u64,
) -> Result<(), String> {
    let mut out = File::create(out_path)
        .map_err(|e| format!("Failed to create temporary archive preview file: {}", e))?;
    let mut limited = reader.take(max_bytes.saturating_add(1));
    let copied = io::copy(&mut limited, &mut out)
        .map_err(|e| format!("Failed to extract archive entry to temp file: {}", e))?;
    if copied > max_bytes {
        return Err(format!(
            "Entry exceeds external-open size limit ({} bytes)",
            max_bytes
        ));
    }
    Ok(())
}

/// Extract a single archive entry into a deterministic, managed temp path so the OS default app can open it.
pub fn extract_single_archive_entry_to_temp(
    archive_path: &str,
    entry_path: &str,
    password: Option<&str>,
) -> Result<PathBuf, String> {
    extract_single_archive_entry_to_temp_with_root(
        &archive_open_temp_root(),
        archive_path,
        entry_path,
        password,
    )
}

pub fn extract_single_archive_entry_to_temp_with_root(
    temp_root: &Path,
    archive_path: &str,
    entry_path: &str,
    password: Option<&str>,
) -> Result<PathBuf, String> {
    let archive = Path::new(archive_path);
    if !archive.is_file() {
        return Err("Archive file does not exist".to_string());
    }
    let format = ArchiveFormat::from_path(archive).ok_or_else(|| {
        "Unsupported archive format (supported: .zip, .cbz, .7z, .cb7, .rar, .cbr, .tar, .tar.gz, .tgz)"
            .to_string()
    })?;

    let normalized_target = normalize_entry_path(entry_path);
    validate_archive_relative_path(&normalized_target)?;

    let raw_name = normalized_target
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Invalid archive entry path".to_string())?;
    let safe_name = crate::system_ops::validate_safe_entry_name(raw_name)?;

    let cache_hash = ArchivePreviewSessionStore::compute_cache_key(
        archive,
        &normalized_target,
        MAX_OPEN_ARCHIVE_ENTRY_BYTES,
        password,
    );
    let entry_dir = temp_root.join(&cache_hash[..16]);
    let target_path = entry_dir.join(&safe_name);
    if target_path.is_file() {
        return Ok(target_path);
    }

    std::fs::create_dir_all(&entry_dir)
        .map_err(|e| format!("Failed to create temporary archive directory: {}", e))?;
    let part_path = entry_dir.join(format!(".{}.part", uuid::Uuid::new_v4()));

    let extract_res: Result<(), String> = match format {
        ArchiveFormat::Zip => (|| {
            let file =
                File::open(archive).map_err(|e| format!("Failed to open zip archive: {}", e))?;
            let mut zip =
                ZipArchive::new(file).map_err(|e| format!("Failed to parse zip archive: {}", e))?;
            let pw = normalize_password(password);

            let mut matched: Option<(usize, bool, u64)> = None;
            for i in 0..zip.len() {
                let raw = zip
                    .by_index_raw(i)
                    .map_err(|e| format!("Failed to inspect zip entry: {}", e))?;
                if raw.is_dir() {
                    continue;
                }
                if let Some(mode) = raw.unix_mode() {
                    if (mode & 0o170000) == 0o120000 {
                        continue;
                    }
                }
                let Ok(name) = raw.name() else {
                    continue;
                };
                if normalize_entry_path(&name) == normalized_target {
                    matched = Some((i, raw.encrypted(), raw.size()));
                    break;
                }
            }

            let Some((idx, is_encrypted, declared_size)) = matched else {
                return Err(format!(
                    "Entry not found in archive: {}",
                    normalized_target
                ));
            };
            if declared_size > MAX_OPEN_ARCHIVE_ENTRY_BYTES {
                return Err(format!(
                    "Entry exceeds external-open size limit ({} > {} bytes)",
                    declared_size, MAX_OPEN_ARCHIVE_ENTRY_BYTES
                ));
            }

            if is_encrypted {
                let Some(pass) = pw else {
                    return Err(format_archive_password_error(
                        false,
                        "ZIP entry is encrypted",
                    ));
                };
                let mut entry = zip.by_index_decrypt(idx, pass.as_bytes()).map_err(|e| {
                    let msg = e.to_string();
                    if matches!(e, zip::result::ZipError::InvalidPassword)
                        || is_password_error_message(&msg)
                    {
                        format_archive_password_error(true, &msg)
                    } else {
                        format!("Failed to decrypt zip entry: {}", msg)
                    }
                })?;
                copy_bounded_to_file(&mut entry, &part_path, MAX_OPEN_ARCHIVE_ENTRY_BYTES).map_err(
                    |e| {
                        let lower = e.to_ascii_lowercase();
                        if lower.contains("crc")
                            || lower.contains("invalid")
                            || lower.contains("corrupt")
                            || is_password_error_message(&e)
                        {
                            format_archive_password_error(true, &e)
                        } else {
                            e
                        }
                    },
                )
            } else {
                let mut entry = zip
                    .by_index(idx)
                    .map_err(|e| format!("Failed to read zip entry: {}", e))?;
                copy_bounded_to_file(&mut entry, &part_path, MAX_OPEN_ARCHIVE_ENTRY_BYTES)
            }
        })(),
        ArchiveFormat::Tar | ArchiveFormat::TarGz => {
            let copy_tar = |reader: &mut dyn Read| -> Result<(), String> {
                let mut tar = tar::Archive::new(reader);
                let entries = tar
                    .entries()
                    .map_err(|e| format!("Failed to read tar archive entries: {}", e))?;
                for entry_res in entries {
                    let mut entry =
                        entry_res.map_err(|e| format!("Failed to inspect tar entry: {}", e))?;
                    let et = entry.header().entry_type();
                    if !matches!(et, tar::EntryType::Regular | tar::EntryType::Continuous) {
                        continue;
                    }
                    let raw_path = entry
                        .path()
                        .map_err(|e| format!("Failed to decode tar entry path: {}", e))?
                        .to_string_lossy()
                        .to_string();
                    if normalize_entry_path(&raw_path) == normalized_target {
                        let declared_size = entry.header().size().unwrap_or(0);
                        if declared_size > MAX_OPEN_ARCHIVE_ENTRY_BYTES {
                            return Err(format!(
                                "Entry exceeds external-open size limit ({} > {} bytes)",
                                declared_size, MAX_OPEN_ARCHIVE_ENTRY_BYTES
                            ));
                        }
                        return copy_bounded_to_file(
                            &mut entry,
                            &part_path,
                            MAX_OPEN_ARCHIVE_ENTRY_BYTES,
                        );
                    }
                }
                Err(format!(
                    "Entry not found in archive: {}",
                    normalized_target
                ))
            };
            let file =
                File::open(archive).map_err(|e| format!("Failed to open tar archive: {}", e))?;
            if format == ArchiveFormat::TarGz {
                let mut dec = GzDecoder::new(file);
                copy_tar(&mut dec)
            } else {
                let mut f = file;
                copy_tar(&mut f)
            }
        }
        ArchiveFormat::SevenZip => (|| {
            let pw = normalize_password(password);
            let sz_pw = match pw {
                Some(p) => sevenz_rust2::Password::from(p),
                None => sevenz_rust2::Password::empty(),
            };
            let mut reader = sevenz_rust2::ArchiveReader::open(archive, sz_pw).map_err(|e| {
                let msg = e.to_string();
                if is_password_error_message(&msg) {
                    format_archive_password_error(pw.is_some(), &msg)
                } else {
                    format!("Failed to open 7z archive: {}", msg)
                }
            })?;
            let matched_meta = reader
                .archive()
                .files
                .iter()
                .find(|e| {
                    !e.is_directory()
                        && e.has_stream()
                        && normalize_entry_path(e.name()) == normalized_target
                })
                .map(|e| e.size());
            let Some(declared_size) = matched_meta else {
                return Err(format!(
                    "Entry not found in archive: {}",
                    normalized_target
                ));
            };
            if declared_size > MAX_OPEN_ARCHIVE_ENTRY_BYTES {
                return Err(format!(
                    "Entry exceeds external-open size limit ({} > {} bytes)",
                    declared_size, MAX_OPEN_ARCHIVE_ENTRY_BYTES
                ));
            }
            let mut extracted: Option<Result<(), String>> = None;
            let iter_res = reader.for_each_entries(|entry, content_reader| {
                if !entry.is_directory()
                    && entry.has_stream()
                    && normalize_entry_path(entry.name()) == normalized_target
                {
                    extracted = Some(copy_bounded_to_file(
                        &mut *content_reader,
                        &part_path,
                        MAX_OPEN_ARCHIVE_ENTRY_BYTES,
                    ));
                    return Ok(false);
                }
                Ok(true)
            });
            if let Some(res) = extracted {
                return res.map_err(|e| {
                    if is_password_error_message(&e) || e.to_ascii_lowercase().contains("crc") {
                        format_archive_password_error(pw.is_some(), &e)
                    } else {
                        e
                    }
                });
            }
            if let Err(e) = iter_res {
                let msg = e.to_string();
                if is_password_error_message(&msg) || msg.to_ascii_lowercase().contains("crc") {
                    return Err(format_archive_password_error(pw.is_some(), &msg));
                }
                return Err(format!("Failed to read 7z entry: {}", msg));
            }
            Err(format!(
                "Entry not found in archive: {}",
                normalized_target
            ))
        })(),
        ArchiveFormat::Rar => (|| {
            let bytes = read_rar_entry_bytes(
                archive,
                &normalized_target,
                MAX_OPEN_ARCHIVE_ENTRY_BYTES,
                password,
            )?;
            std::fs::write(&part_path, bytes)
                .map_err(|e| format!("Failed to write temporary archive entry: {}", e))
        })(),
    };

    if let Err(err) = extract_res {
        let _ = std::fs::remove_file(&part_path);
        return Err(err);
    }

    if target_path.is_file() {
        let _ = std::fs::remove_file(&part_path);
        return Ok(target_path);
    }

    if let Err(err) = std::fs::rename(&part_path, &target_path) {
        let _ = std::fs::remove_file(&part_path);
        if target_path.is_file() {
            return Ok(target_path);
        }
        return Err(format!("Failed to finalize temporary archive file: {}", err));
    }

    Ok(target_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::GzEncoder;
    use flate2::Compression;
    use std::fs;
    use std::io::Write;
    use std::path::PathBuf;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn temp_test_dir(prefix: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rfm_arch_preview_{}_{}", prefix, uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn create_sample_zip(path: &Path, entries: &[(&str, &[u8])]) {
        let file = File::create(path).unwrap();
        let mut writer = ZipWriter::new(file);
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        for (name, data) in entries {
            writer.start_file(*name, opts).unwrap();
            writer.write_all(data).unwrap();
        }
        writer.finish().unwrap();
    }

    fn create_sample_tar_gz(path: &Path, entries: &[(&str, &[u8])]) {
        let file = File::create(path).unwrap();
        let enc = GzEncoder::new(file, Compression::default());
        let mut builder = tar::Builder::new(enc);
        for (name, data) in entries {
            let mut header = tar::Header::new_gnu();
            header.set_size(data.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            builder.append_data(&mut header, *name, *data).unwrap();
        }
        builder.finish().unwrap();
    }

    #[test]
    fn test_encode_base64_rfc4648_vectors() {
        assert_eq!(encode_base64(b""), "");
        assert_eq!(encode_base64(b"f"), "Zg==");
        assert_eq!(encode_base64(b"fo"), "Zm8=");
        assert_eq!(encode_base64(b"foo"), "Zm9v");
        assert_eq!(encode_base64(b"foob"), "Zm9vYg==");
        assert_eq!(encode_base64(b"fooba"), "Zm9vYmE=");
        assert_eq!(encode_base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn test_natural_sort_order() {
        let mut names = vec!["page10.jpg", "page2.jpg", "page1.jpg", "Page03.jpg", "cover.png"];
        names.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            names,
            vec!["cover.png", "page1.jpg", "page2.jpg", "Page03.jpg", "page10.jpg"]
        );
    }

    #[test]
    fn test_archive_format_detection() {
        assert_eq!(ArchiveFormat::from_path(Path::new("album.zip")), Some(ArchiveFormat::Zip));
        assert_eq!(ArchiveFormat::from_path(Path::new("comic.CBZ")), Some(ArchiveFormat::Zip));
        assert_eq!(ArchiveFormat::from_path(Path::new("photos.tar")), Some(ArchiveFormat::Tar));
        assert_eq!(ArchiveFormat::from_path(Path::new("photos.tar.gz")), Some(ArchiveFormat::TarGz));
        assert_eq!(ArchiveFormat::from_path(Path::new("photos.tgz")), Some(ArchiveFormat::TarGz));
        assert_eq!(ArchiveFormat::from_path(Path::new("pack.7z")), Some(ArchiveFormat::SevenZip));
        assert_eq!(ArchiveFormat::from_path(Path::new("comic.CB7")), Some(ArchiveFormat::SevenZip));
        assert_eq!(ArchiveFormat::from_path(Path::new("pack.rar")), Some(ArchiveFormat::Rar));
        assert_eq!(ArchiveFormat::from_path(Path::new("comic.CBR")), Some(ArchiveFormat::Rar));
        assert_eq!(ArchiveFormat::from_path(Path::new("single.gz")), None);
        assert_eq!(ArchiveFormat::from_path(Path::new("notes.txt")), None);
    }

    #[test]
    fn test_list_and_read_7z_images() {
        let dir = temp_test_dir("7z");
        let sz_path = dir.join("gallery.7z");
        let png_bytes = b"\x89PNG\r\n\x1a\nfake-7z-png";

        {
            let mut writer = sevenz_rust2::ArchiveWriter::create(&sz_path).unwrap();
            let entry = sevenz_rust2::ArchiveEntry::new_file("album/pic1.png");
            writer
                .push_archive_entry(entry, Some(std::io::Cursor::new(png_bytes)))
                .unwrap();
            let txt_entry = sevenz_rust2::ArchiveEntry::new_file("album/readme.txt");
            writer
                .push_archive_entry(txt_entry, Some(std::io::Cursor::new(b"ignore")))
                .unwrap();
            writer.finish().unwrap();
        }

        let listed = list_archive_images(&sz_path.to_string_lossy()).unwrap();
        assert_eq!(listed.format, "7z");
        assert_eq!(listed.images.len(), 1);
        assert_eq!(listed.images[0].entry_path, "album/pic1.png");
        assert_eq!(listed.images[0].mime_type, "image/png");

        let read = read_archive_image(&sz_path.to_string_lossy(), "album/pic1.png", None).unwrap();
        assert_eq!(read.data_base64, encode_base64(png_bytes));

        let err_size = read_archive_image(&sz_path.to_string_lossy(), "album/pic1.png", Some(4)).unwrap_err();
        assert!(err_size.contains("exceeds per-entry preview limit"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_corrupted_rar_returns_clean_error() {
        let dir = temp_test_dir("rar");
        let rar_path = dir.join("broken.rar");
        fs::write(&rar_path, b"not-a-valid-rar-file").unwrap();

        let err = list_archive_images(&rar_path.to_string_lossy()).unwrap_err();
        assert!(!err.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_parse_virtual_archive_path_and_read_archive_directory() {
        assert_eq!(
            parse_virtual_archive_path("D:/comics/vol1.cbz::"),
            Some(("D:/comics/vol1.cbz".to_string(), "".to_string()))
        );
        assert_eq!(
            parse_virtual_archive_path("D:/comics/vol1.cbz::ch1/sub/"),
            Some(("D:/comics/vol1.cbz".to_string(), "ch1/sub".to_string()))
        );
        assert_eq!(parse_virtual_archive_path("D:/regular/folder"), None);
        assert_eq!(parse_virtual_archive_path("D:/notes.txt::foo"), None);

        let dir = temp_test_dir("vdir");
        let zip_path = dir.join("album.zip");
        create_sample_zip(
            &zip_path,
            &[
                ("cover.png", b"png"),
                ("ch1/page10.jpg", b"jpg10"),
                ("ch1/page2.jpg", b"jpg2"),
                ("ch1/notes.txt", b"hello"),
                ("__MACOSX/._cover.png", b"noise"),
            ],
        );

        let root = read_archive_directory(&zip_path.to_string_lossy(), "").unwrap();
        assert_eq!(root.total_dirs, 1);
        assert_eq!(root.total_files, 1);
        assert_eq!(root.entries[0].name, "ch1");
        assert!(root.entries[0].is_dir);
        assert_eq!(root.entries[1].name, "cover.png");
        assert_eq!(root.entries[1].kind, EntryKind::Image);
        assert_eq!(root.parent_path, Some(normalize_path_str(&dir)));

        let sub = read_archive_directory(&zip_path.to_string_lossy(), "ch1").unwrap();
        assert_eq!(sub.total_dirs, 0);
        assert_eq!(sub.total_files, 3);
        assert_eq!(sub.entries[0].name, "notes.txt");
        assert_eq!(sub.entries[1].name, "page2.jpg");
        assert_eq!(sub.entries[2].name, "page10.jpg");
        assert!(sub.parent_path.as_deref().unwrap().ends_with("album.zip::"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_list_and_read_zip_images_filters_noise_and_sorts_naturally() {
        let dir = temp_test_dir("zip");
        let zip_path = dir.join("comic.cbz");
        let png_bytes = b"\x89PNG\r\n\x1a\nfake-png-body";
        let jpg_bytes = b"\xff\xd8\xff\xe0fake-jpg-body";

        create_sample_zip(
            &zip_path,
            &[
                ("chapter1/page10.jpg", jpg_bytes),
                ("chapter1/page2.png", png_bytes),
                ("chapter1/readme.txt", b"not an image"),
                ("__MACOSX/chapter1/._page2.png", b"mac resource fork"),
                ("chapter1/._hidden.jpg", b"apple double"),
            ],
        );

        let listed = list_archive_images(&zip_path.to_string_lossy()).unwrap();
        assert_eq!(listed.format, "zip");
        assert_eq!(listed.total_entries, 5);
        assert_eq!(listed.images.len(), 2);
        assert_eq!(listed.images[0].entry_path, "chapter1/page2.png");
        assert_eq!(listed.images[0].mime_type, "image/png");
        assert_eq!(listed.images[1].entry_path, "chapter1/page10.jpg");
        assert_eq!(listed.images[1].mime_type, "image/jpeg");

        let read = read_archive_image(&zip_path.to_string_lossy(), "chapter1/page2.png", None).unwrap();
        assert_eq!(read.size, png_bytes.len() as u64);
        assert_eq!(read.mime_type, "image/png");
        assert_eq!(read.data_base64, encode_base64(png_bytes));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_list_and_read_tar_gz_images() {
        let dir = temp_test_dir("targz");
        let tgz_path = dir.join("gallery.tar.gz");
        let svg_bytes = b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>";

        create_sample_tar_gz(
            &tgz_path,
            &[
                ("docs/info.md", b"# readme"),
                ("imgs/icon.svg", svg_bytes),
            ],
        );

        let listed = list_archive_images(&tgz_path.to_string_lossy()).unwrap();
        assert_eq!(listed.format, "tar.gz");
        assert_eq!(listed.images.len(), 1);
        assert_eq!(listed.images[0].name, "icon.svg");
        assert_eq!(listed.images[0].mime_type, "image/svg+xml");

        let read = read_archive_image(&tgz_path.to_string_lossy(), "imgs/icon.svg", None).unwrap();
        assert_eq!(read.data_base64, encode_base64(svg_bytes));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_empty_or_no_image_archive_returns_empty_list() {
        let dir = temp_test_dir("empty");
        let zip_path = dir.join("text_only.zip");
        create_sample_zip(&zip_path, &[("notes.txt", b"hello")]);

        let listed = list_archive_images(&zip_path.to_string_lossy()).unwrap();
        assert!(listed.images.is_empty());
        assert_eq!(listed.total_entries, 1);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_security_blocks_path_traversal_and_oversized_image() {
        let dir = temp_test_dir("sec");
        let zip_path = dir.join("photos.zip");
        let big_payload = vec![0xABu8; 4096];
        create_sample_zip(&zip_path, &[("big.png", &big_payload)]);

        // Path traversal must fail fast
        let err_traversal = read_archive_image(&zip_path.to_string_lossy(), "../evil.png", None).unwrap_err();
        assert!(err_traversal.contains("Zip Slip"), "unexpected error: {}", err_traversal);

        // Oversized image beyond limit must fail fast
        let err_size = read_archive_image(&zip_path.to_string_lossy(), "big.png", Some(1024)).unwrap_err();
        assert!(err_size.contains("exceeds per-entry preview limit"), "unexpected error: {}", err_size);

        // Missing entry must fail fast
        let err_missing = read_archive_image(&zip_path.to_string_lossy(), "missing.png", None).unwrap_err();
        assert!(err_missing.contains("not found"), "unexpected error: {}", err_missing);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_encrypted_aes_zip_preview_and_extraction_with_password() {
        let dir = temp_test_dir("aes_zip");
        let zip_path = dir.join("secret.zip");
        let png_bytes = b"\x89PNG\r\n\x1a\nSECRET_IMAGE_BYTES";

        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .with_aes_encryption(zip::AesMode::Aes256, "s3cr3t!");
            writer.start_file("album/cover.png", opts).unwrap();
            writer.write_all(png_bytes).unwrap();
            writer.finish().unwrap();
        }

        // Listing works even without password for standard ZIP
        let listed = list_archive_images(&zip_path.to_string_lossy()).unwrap();
        assert_eq!(listed.images.len(), 1);
        assert_eq!(listed.images[0].entry_path, "album/cover.png");

        // Reading without password returns ARCHIVE_PASSWORD_REQUIRED
        let err_req = read_archive_image(&zip_path.to_string_lossy(), "album/cover.png", None)
            .unwrap_err();
        assert!(
            err_req.starts_with(ERR_ARCHIVE_PASSWORD_REQUIRED),
            "expected PASSWORD_REQUIRED, got: {}",
            err_req
        );

        // Reading with wrong password returns ARCHIVE_INVALID_PASSWORD
        let err_bad = read_archive_image_with_password(
            &zip_path.to_string_lossy(),
            "album/cover.png",
            None,
            Some("wrong-pass"),
        )
        .unwrap_err();
        assert!(
            err_bad.starts_with(ERR_ARCHIVE_INVALID_PASSWORD),
            "expected INVALID_PASSWORD, got: {}",
            err_bad
        );

        // Reading with correct password succeeds
        let ok = read_archive_image_with_password(
            &zip_path.to_string_lossy(),
            "album/cover.png",
            None,
            Some("s3cr3t!"),
        )
        .unwrap();
        assert_eq!(ok.data_base64, encode_base64(png_bytes));

        // Extraction without password fails with ARCHIVE_PASSWORD_REQUIRED
        let out_dir = dir.join("out");
        let ext_req = crate::system_ops::extract_archive_to_dir_with_password(
            &zip_path.to_string_lossy(),
            Some(out_dir.to_string_lossy().to_string()),
            None,
        )
        .unwrap_err();
        assert!(
            ext_req.starts_with(ERR_ARCHIVE_PASSWORD_REQUIRED),
            "expected PASSWORD_REQUIRED on extract, got: {}",
            ext_req
        );

        // Extraction with correct password succeeds
        crate::system_ops::extract_archive_to_dir_with_password(
            &zip_path.to_string_lossy(),
            Some(out_dir.to_string_lossy().to_string()),
            Some("s3cr3t!"),
        )
        .unwrap();
        assert_eq!(fs::read(out_dir.join("album/cover.png")).unwrap(), png_bytes);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_read_archive_entry_bytes_supports_all_media_and_docs() {
        let dir = temp_test_dir("generic_entry");
        let zip_path = dir.join("bundle.zip");
        let pdf_bytes = b"%PDF-1.7\nhello-pdf";
        let mp4_bytes = b"\x00\x00\x00\x18ftypmp42media-bytes";
        let md_bytes = b"# Title\nSome markdown";
        let html_bytes = b"<script>alert(1)</script>";

        create_sample_zip(
            &zip_path,
            &[
                ("docs/manual.pdf", pdf_bytes),
                ("video/clip.mp4", mp4_bytes),
                ("notes/README.md", md_bytes),
                ("web/page.html", html_bytes),
            ],
        );

        let pdf = read_archive_entry_bytes(&zip_path.to_string_lossy(), "docs/manual.pdf", None, None).unwrap();
        assert_eq!(pdf.mime_type, "application/pdf");
        assert_eq!(pdf.bytes, pdf_bytes);

        let mp4 = read_archive_entry_bytes(&zip_path.to_string_lossy(), "video/clip.mp4", None, None).unwrap();
        assert_eq!(mp4.mime_type, "video/mp4");
        assert_eq!(mp4.bytes, mp4_bytes);

        let md = read_archive_entry_bytes(&zip_path.to_string_lossy(), "notes/README.md", None, None).unwrap();
        assert_eq!(md.mime_type, "text/plain; charset=utf-8");
        assert_eq!(md.bytes, md_bytes);

        let html = read_archive_entry_bytes(&zip_path.to_string_lossy(), "web/page.html", None, None).unwrap();
        assert_eq!(html.mime_type, "text/plain; charset=utf-8");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_archive_preview_session_store_http_200_206_416_404_head_and_eviction() {
        let dir = temp_test_dir("session_store");
        let zip_path = dir.join("media.zip");
        let payload_a = b"0123456789"; // 10 bytes
        let payload_b = b"ABCDEFGHIJ"; // 10 bytes

        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .with_aes_encryption(zip::AesMode::Aes256, "pw-secret");
            writer.start_file("a.mp4", opts).unwrap();
            writer.write_all(payload_a).unwrap();
            writer.start_file("b.pdf", opts).unwrap();
            writer.write_all(payload_b).unwrap();
            writer.finish().unwrap();
        }

        // Max 2 entries, max 15 bytes -> caching B must evict A
        let store = ArchivePreviewSessionStore::with_limits(2, 15);

        let prep_a = store
            .prepare_entry(&zip_path.to_string_lossy(), "a.mp4", None, Some("pw-secret"))
            .unwrap();
        assert!(!prep_a.url.contains("pw-secret"));
        assert!(!prep_a.url.contains("?"));
        assert_eq!(prep_a.mime_type, "video/mp4");
        assert_eq!(prep_a.size, 10);

        // Full 200 response
        let full = store.resolve_http_request(&format!("/{}", prep_a.token), None, false);
        assert_eq!(full.status, 200);
        assert!(full.accept_ranges);
        assert_eq!(full.body, payload_a);

        // HEAD returns empty body with full Content-Length
        let head = store.resolve_http_request(&format!("/{}", prep_a.token), None, true);
        assert_eq!(head.status, 200);
        assert_eq!(head.content_length, 10);
        assert!(head.body.is_empty());

        // Range: bytes=0-3
        let r1 = store.resolve_http_request(&format!("/{}", prep_a.token), Some("bytes=0-3"), false);
        assert_eq!(r1.status, 206);
        assert_eq!(r1.content_range.as_deref(), Some("bytes 0-3/10"));
        assert_eq!(r1.body, b"0123");

        // Range: bytes=4-
        let r2 = store.resolve_http_request(&format!("/{}", prep_a.token), Some("bytes=4-"), false);
        assert_eq!(r2.status, 206);
        assert_eq!(r2.content_range.as_deref(), Some("bytes 4-9/10"));
        assert_eq!(r2.body, b"456789");

        // Range: bytes=-4
        let r3 = store.resolve_http_request(&format!("/{}", prep_a.token), Some("bytes=-4"), false);
        assert_eq!(r3.status, 206);
        assert_eq!(r3.content_range.as_deref(), Some("bytes 6-9/10"));
        assert_eq!(r3.body, b"6789");

        // Range unsatisfiable -> 416
        let r416 = store.resolve_http_request(&format!("/{}", prep_a.token), Some("bytes=10-12"), false);
        assert_eq!(r416.status, 416);
        assert_eq!(r416.content_range.as_deref(), Some("bytes */10"));

        // Malformed token -> 400, Unknown token -> 404
        let bad_tok = store.resolve_http_request("/../etc/passwd", None, false);
        assert_eq!(bad_tok.status, 400);
        let missing_tok = store.resolve_http_request("/00000000-0000-0000-0000-000000000000", None, false);
        assert_eq!(missing_tok.status, 404);

        // Prepare B (10 bytes): 10 + 10 > 15 so A must be evicted
        let prep_b = store
            .prepare_entry(&zip_path.to_string_lossy(), "b.pdf", None, Some("pw-secret"))
            .unwrap();
        assert_eq!(prep_b.mime_type, "application/pdf");

        let evicted_a = store.resolve_http_request(&format!("/{}", prep_a.token), None, false);
        assert_eq!(evicted_a.status, 404);
        let live_b = store.resolve_http_request(&format!("/{}", prep_b.token), None, false);
        assert_eq!(live_b.status, 200);
        assert_eq!(live_b.body, payload_b);

        // Verified password is remembered in-memory and cleared on store.clear()
        assert_eq!(
            store.resolve_password(&zip_path.to_string_lossy(), None).as_deref(),
            Some("pw-secret")
        );
        store.clear();
        assert_eq!(store.resolve_password(&zip_path.to_string_lossy(), None), None);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_extract_single_archive_entry_to_temp_plain_and_encrypted() {
        let dir = temp_test_dir("open_temp");
        let temp_root = dir.join("open_cache");
        let zip_path = dir.join("docs.zip");
        let payload = b"%PDF-1.7\ntemp-open-test";

        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .with_aes_encryption(zip::AesMode::Aes256, "open-pw");
            writer.start_file("sub/manual.pdf", opts).unwrap();
            writer.write_all(payload).unwrap();
            writer.finish().unwrap();
        }

        // Missing password fails fast
        let err_req = extract_single_archive_entry_to_temp_with_root(
            &temp_root,
            &zip_path.to_string_lossy(),
            "sub/manual.pdf",
            None,
        )
        .unwrap_err();
        assert!(err_req.starts_with(ERR_ARCHIVE_PASSWORD_REQUIRED));

        // Wrong password fails fast
        let err_bad = extract_single_archive_entry_to_temp_with_root(
            &temp_root,
            &zip_path.to_string_lossy(),
            "sub/manual.pdf",
            Some("wrong"),
        )
        .unwrap_err();
        assert!(err_bad.starts_with(ERR_ARCHIVE_INVALID_PASSWORD));

        // Valid password extracts deterministically and preserves filename
        let out1 = extract_single_archive_entry_to_temp_with_root(
            &temp_root,
            &zip_path.to_string_lossy(),
            "sub/manual.pdf",
            Some("open-pw"),
        )
        .unwrap();
        assert_eq!(out1.file_name().and_then(|s| s.to_str()), Some("manual.pdf"));
        assert_eq!(fs::read(&out1).unwrap(), payload);

        // Second call reuses same materialized path
        let out2 = extract_single_archive_entry_to_temp_with_root(
            &temp_root,
            &zip_path.to_string_lossy(),
            "sub/manual.pdf",
            Some("open-pw"),
        )
        .unwrap();
        assert_eq!(out1, out2);

        // Zip Slip blocked
        let err_slip = extract_single_archive_entry_to_temp_with_root(
            &temp_root,
            &zip_path.to_string_lossy(),
            "../evil.pdf",
            Some("open-pw"),
        )
        .unwrap_err();
        assert!(err_slip.contains("Zip Slip"));

        let _ = fs::remove_dir_all(&dir);
    }
}
