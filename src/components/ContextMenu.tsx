import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  FolderOpen,
  ExternalLink,
  Terminal,
  Copy,
  Scissors,
  ClipboardPaste,
  Edit3,
  Wand2,
  Trash2,
  ShieldAlert,
  Archive,
  PackageOpen,
  Hash,
  BookmarkPlus,
  FolderPlus,
  FilePlus,
  RefreshCw,
  CopyCheck,
  Info,
  AppWindow,
} from "lucide-react";
import { useTranslation } from "../i18n";
import {
  isSupportedArchiveEntry,
} from "../../plugins/archive-images/archiveImageUtils";
import type { FileEntry, PaneId } from "../types";

export type ContextMenuActionId =
  | "open_dir"
  | "open_in_new_tab"
  | "open_archive_inspector"
  | "bookmark_dir"
  | "bookmark_selected_dirs"
  | "open_terminal_here"
  | "open_terminal_current"
  | "open_system"
  | "extract_archive"
  | "compute_checksum"
  | "new_folder"
  | "new_file"
  | "paste_here"
  | "refresh_force"
  | "details_current"
  | "details"
  | "copy"
  | "cut"
  | "inline_rename"
  | "batch_rename"
  | "compress_zip"
  | "copy_path"
  | "reveal_in_shell"
  | "native_context_menu"
  | "trash"
  | "delete_permanent";

const VIEWPORT_MARGIN = 8;

/**
 * Computes a menu origin that keeps the whole menu inside the viewport.
 * If the menu would overflow the bottom/right edge it opens upward/leftward
 * from the cursor; if it still does not fit, it is clamped to the margin.
 */
export function computeMenuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin: number = VIEWPORT_MARGIN
): { left: number; top: number } {
  const place = (pos: number, size: number, viewport: number) => {
    if (pos + size + margin <= viewport) return Math.max(margin, pos);
    const flipped = pos - size;
    if (flipped >= margin) return flipped;
    return Math.max(margin, viewport - size - margin);
  };
  return {
    left: place(x, width, viewportWidth),
    top: place(y, height, viewportHeight),
  };
}

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  pane: PaneId;
  targetEntry: FileEntry | null;
  selectedEntries: FileEntry[];
  currentDirPath: string;
}

interface ContextMenuProps {
  menu: ContextMenuState;
  hasClipboard: boolean;
  supportsNativeMenu?: boolean;
  onClose: () => void;
  onAction: (action: ContextMenuActionId, entry: FileEntry | null) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  hasClipboard,
  supportsNativeMenu = false,
  onClose,
  onAction,
}) => {
  const { t, format } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu.visible || !menuRef.current) {
      setPos(null);
      return;
    }
    const rect = menuRef.current.getBoundingClientRect();
    setPos(
      computeMenuPosition(
        menu.x,
        menu.y,
        rect.width,
        rect.height,
        window.innerWidth,
        window.innerHeight
      )
    );
  }, [menu.visible, menu.x, menu.y, menu.targetEntry, menu.selectedEntries, hasClipboard, supportsNativeMenu]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (menu.visible) {
      window.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("keydown", handleEsc);
    }
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menu.visible, onClose]);

  if (!menu.visible) return null;

  const entry = menu.targetEntry;
  const count = menu.selectedEntries.length;
  const isMulti = count > 1;
  const isDir = entry?.isDir ?? false;
  const selectedDirs = menu.selectedEntries.filter((e) => e.isDir);
  const isArchive = entry?.kind === "archive";
  const isBrowsableArchive = Boolean(entry && isSupportedArchiveEntry(entry));
  const isExecutableOrScript =
    entry?.kind === "executable" ||
    ["ps1", "sh", "bat", "cmd", "py"].includes(
      (entry?.extension || "").toLowerCase()
    );


  const Item: React.FC<{
    icon: React.ReactNode;
    label: string;
    actionId: ContextMenuActionId;
    shortcut?: string;
    danger?: boolean;
    disabled?: boolean;
    target?: FileEntry | null;
  }> = ({ icon, label, actionId, shortcut, danger, disabled, target = entry }) => (
    <button
      type="button"
      data-context-action={actionId}
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          onAction(actionId, target);
          onClose();
        }
      }}
      className={`w-full flex items-center justify-between px-3 py-1.5 text-left text-xs rounded transition-colors ${
        disabled
          ? "opacity-40 cursor-not-allowed text-slate-500"
          : danger
          ? "text-rose-400 hover:bg-rose-500/20"
          : "text-slate-200 hover:bg-accent-600/30 hover:text-white"
      }`}
    >
      <span className="flex items-center gap-2.5 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      {shortcut && (
        <span className="ml-4 text-[10px] text-slate-400 font-mono shrink-0">
          {shortcut}
        </span>
      )}
    </button>
  );

  return (
    <div
      ref={menuRef}
      style={{
        left: pos?.left ?? menu.x,
        top: pos?.top ?? menu.y,
        maxHeight: `calc(100vh - ${VIEWPORT_MARGIN * 2}px)`,
        visibility: pos ? "visible" : "hidden",
      }}
      className="fixed z-50 w-64 overflow-y-auto bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-lg shadow-2xl p-1.5 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Header showing current context target */}
      <div className="px-2.5 py-1 mb-1 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
        <span className="truncate font-medium text-slate-300">
          {!entry
            ? t.contextMenu.headerEmptySpace
            : isMulti
            ? format(t.contextMenu.headerMultiSelected, { count })
            : isDir
            ? format(t.contextMenu.headerDir, { name: entry.name })
            : format(t.contextMenu.headerFile, { name: entry.name })}
        </span>
      </div>

      {/* Multi-select batch bookmarking */}
      {isMulti && selectedDirs.length > 0 && (
        <>
          <Item
            icon={<BookmarkPlus size={14} className="text-purple-400" />}
            label={format(t.contextMenu.batchBookmarkDirsCount, {
              count: selectedDirs.length,
            })}
            actionId="bookmark_selected_dirs"
            target={null}
          />
          <div className="my-1 border-t border-slate-800" />
        </>
      )}

      {/* Single directory actions */}
      {entry && isDir && !isMulti && (
        <>
          <Item
            icon={<FolderOpen size={14} className="text-amber-400" />}
            label={t.contextMenu.open}
            shortcut="Enter"
            actionId="open_dir"
          />
          <Item
            icon={<FolderPlus size={14} className="text-accent-400" />}
            label={t.contextMenu.openInNewTab}
            shortcut="Ctrl+Click"
            actionId="open_in_new_tab"
          />
          <Item
            icon={<BookmarkPlus size={14} className="text-purple-400" />}
            label={t.contextMenu.bookmarkDir}
            actionId="bookmark_dir"
          />
          <Item
            icon={<Terminal size={14} className="text-cyan-400" />}
            label={t.contextMenu.openTerminalDir}
            shortcut="Ctrl+`"
            actionId="open_terminal_here"
          />
          <div className="my-1 border-t border-slate-800" />
        </>
      )}

      {/* Single file actions */}
      {entry && !isDir && !isMulti && (
        <>
          {isBrowsableArchive && (
            <Item
              icon={<Archive size={14} className="text-amber-400" />}
              label={t.contextMenu.openArchiveInspector}
              shortcut="Enter"
              actionId="open_archive_inspector"
            />
          )}
          <Item
            icon={<ExternalLink size={14} className="text-accent-400" />}
            label={t.contextMenu.openWithSystem}
            shortcut={isBrowsableArchive ? undefined : "Enter"}
            actionId="open_system"
          />
          {isArchive && (
            <Item
              icon={<PackageOpen size={14} className="text-orange-400" />}
              label={t.contextMenu.extractHere}
              actionId="extract_archive"
            />
          )}
          {isExecutableOrScript && (
            <Item
              icon={<Terminal size={14} className="text-rose-400" />}
              label={t.contextMenu.openTerminalParent}
              actionId="open_terminal_here"
            />
          )}
          <Item
            icon={<Hash size={14} className="text-emerald-400" />}
            label={t.contextMenu.computeChecksum}
            actionId="compute_checksum"
          />
          <div className="my-1 border-t border-slate-800" />
        </>
      )}

      {/* Empty area actions */}
      {!entry && (
        <>
          <Item
            icon={<FolderPlus size={14} className="text-amber-400" />}
            label={t.contextMenu.newFolder}
            shortcut="Ctrl+Shift+N"
            actionId="new_folder"
            target={null}
          />
          <Item
            icon={<FilePlus size={14} className="text-sky-400" />}
            label={t.contextMenu.newTextFile}
            actionId="new_file"
            target={null}
          />
          <Item
            icon={<ClipboardPaste size={14} className="text-emerald-400" />}
            label={t.contextMenu.pasteQueue}
            shortcut="Ctrl+V"
            disabled={!hasClipboard}
            actionId="paste_here"
            target={null}
          />
          <Item
            icon={<Terminal size={14} className="text-cyan-400" />}
            label={t.contextMenu.openTerminalCurrent}
            shortcut="Ctrl+`"
            actionId="open_terminal_current"
            target={null}
          />
          <Item
            icon={<RefreshCw size={14} className="text-accent-400" />}
            label={t.contextMenu.forceRefresh}
            shortcut="F5"
            actionId="refresh_force"
            target={null}
          />
          {supportsNativeMenu && (
            <Item
              icon={<AppWindow size={14} className="text-slate-300" />}
              label={t.contextMenu.nativeContextMenu}
              shortcut={t.contextMenu.nativeContextMenuShortcut}
              actionId="native_context_menu"
              target={null}
            />
          )}
          <div className="my-1 border-t border-slate-800" />
          <Item
            icon={<Info size={14} className="text-sky-400" />}
            label={t.contextMenu.currentDirDetails}
            shortcut="Alt+Enter"
            actionId="details_current"
            target={null}
          />
        </>
      )}

      {/* Shared edit & queue actions */}
      {entry && (
        <>
          <Item
            icon={<Copy size={14} />}
            label={
              isMulti
                ? format(t.contextMenu.copySelected, { count })
                : t.contextMenu.copy
            }
            shortcut="Ctrl+C"
            actionId="copy"
          />
          <Item
            icon={<Scissors size={14} />}
            label={
              isMulti
                ? format(t.contextMenu.cutSelected, { count })
                : t.contextMenu.cut
            }
            shortcut="Ctrl+X"
            actionId="cut"
          />
          {hasClipboard && (
            <Item
              icon={<ClipboardPaste size={14} className="text-emerald-400" />}
              label={t.contextMenu.pasteHere}
              shortcut="Ctrl+V"
              actionId="paste_here"
            />
          )}
          <div className="my-1 border-t border-slate-800" />

          {!isMulti && (
            <Item
              icon={<Edit3 size={14} className="text-amber-300" />}
              label={t.contextMenu.rename}
              shortcut="F2"
              actionId="inline_rename"
            />
          )}
          <Item
            icon={<Wand2 size={14} className="text-purple-400" />}
            label={
              isMulti
                ? format(t.contextMenu.batchRenameSelected, { count })
                : t.contextMenu.batchRename
            }
            shortcut={isMulti ? "F2" : "Ctrl+Shift+R"}
            actionId="batch_rename"
          />
          <Item
            icon={<Archive size={14} className="text-orange-400" />}
            label={
              isMulti
                ? format(t.contextMenu.compressZipSelected, { count })
                : t.contextMenu.compressZip
            }
            actionId="compress_zip"
          />
          <Item
            icon={<CopyCheck size={14} className="text-slate-400" />}
            label={t.contextMenu.copyPath}
            actionId="copy_path"
          />
          <Item
            icon={<ExternalLink size={14} className="text-slate-400" />}
            label={t.contextMenu.showInExplorer}
            actionId="reveal_in_shell"
          />
          {supportsNativeMenu && (
            <Item
              icon={<AppWindow size={14} className="text-slate-300" />}
              label={t.contextMenu.nativeContextMenu}
              shortcut={t.contextMenu.nativeContextMenuShortcut}
              actionId="native_context_menu"
            />
          )}

          <div className="my-1 border-t border-slate-800" />
          <Item
            icon={<Trash2 size={14} />}
            label={t.contextMenu.moveToTrash}
            shortcut="Delete"
            danger
            actionId="trash"
          />
          <Item
            icon={<ShieldAlert size={14} />}
            label={t.contextMenu.deletePermanent}
            shortcut="Shift+Delete"
            danger
            actionId="delete_permanent"
          />

          <div className="my-1 border-t border-slate-800" />
          <Item
            icon={<Info size={14} className="text-sky-400" />}
            label={
              isMulti
                ? format(t.contextMenu.detailsSelected, { count })
                : t.contextMenu.details
            }
            shortcut="Alt+Enter"
            actionId="details"
          />
        </>
      )}
    </div>
  );
};
