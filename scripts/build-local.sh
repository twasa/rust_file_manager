#!/usr/bin/env bash
# ==============================================================================
# build-local.sh — Rust File Manager 本地打包與部署腳本 (Bash 版)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# 判定目標部署路徑
DESTINATION="${1:-}"
if [ -n "$DESTINATION" ]; then
  TARGET_DIR="$DESTINATION"
elif [ -n "${RFM_HOME:-}" ]; then
  TARGET_DIR="$RFM_HOME"
else
  TARGET_DIR="$HOME/RFM"
fi

echo "=========================================================="
echo " Rust File Manager 本地打包與部署 (build-local)"
echo " 專案根目錄: $PROJECT_ROOT"
echo " 目標部署目錄: $TARGET_DIR"
echo "=========================================================="

mkdir -p "$TARGET_DIR"
PLUGINS_DEST_DIR="$TARGET_DIR/plugins"
mkdir -p "$PLUGINS_DEST_DIR"

# 清理舊版遺留產物
rm -f "$TARGET_DIR/rust-file-manager" "$TARGET_DIR/rust-file-manager.exe" "$TARGET_DIR/rust-file-manager-portable-windows-x64.exe"
rm -rf "$TARGET_DIR/plugins-packages"

# 1. 編譯主體執行檔 (Portable)
echo ""
echo ">>> [1/2] 開始編譯免安裝版主體執行檔..."
"$SCRIPT_DIR/build-release.sh" --portable-only

RELEASE_ARTIFACTS_DIR="$PROJECT_ROOT/release-artifacts"
OS_TAG="linux"
if [[ "$OSTYPE" == "darwin"* ]]; then
  OS_TAG="macos"
fi

SRC_BIN="$RELEASE_ARTIFACTS_DIR/rust-file-manager-portable-$OS_TAG"
if [ ! -f "$SRC_BIN" ]; then
  CARGO_TARGET="${CARGO_TARGET_DIR:-$PROJECT_ROOT/src-tauri/target}"
  CANDIDATE="$CARGO_TARGET/release/rust-file-manager"
  if [ -f "$CANDIDATE" ]; then
    SRC_BIN="$CANDIDATE"
  fi
fi

if [ -f "$SRC_BIN" ]; then
  cp "$SRC_BIN" "$TARGET_DIR/rfm"
  chmod +x "$TARGET_DIR/rfm"
  echo "   ✔ 已複製主體執行檔至: $TARGET_DIR/rfm"
else
  echo "   [WARN] 未找到主體執行檔: $SRC_BIN"
fi

# 2. 預覽外掛已於編譯期靜態打包至主程式（不再動態載入外部 JS 外掛）
echo ""
echo ">>> [2/2] 所有預覽外掛已靜態內建於主程式，無需額外打包外部 plugins/"

echo ""
echo "=========================================================="
echo " 本地打包與部署完成！"
echo " 部署目錄: $TARGET_DIR"
echo " 執行檔: $TARGET_DIR/rfm"
echo "=========================================================="
