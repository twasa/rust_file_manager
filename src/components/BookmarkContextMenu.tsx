import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDownAZ,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Pencil,
  Terminal,
  Trash2,
} from "lucide-react";
import { useTranslation } from "../i18n";
import type { BookmarkGroup, BookmarkItem } from "../types";

export type BookmarkContextMenuState =
  | {
      type: "bookmark";
      x: number;
      y: number;
      bookmark: BookmarkItem;
    }
  | {
      type: "group";
      x: number;
      y: number;
      group: BookmarkGroup;
      memberCount: number;
    };

interface BookmarkContextMenuProps {
  menu: BookmarkContextMenuState | null;
  groups: BookmarkGroup[];
  onClose: () => void;
  onOpen: (path: string) => void;
  onOpenInNewTab: (path: string) => void;
  onRenameBookmark: (path: string, currentLabel: string) => void;
  onMoveBookmarkToGroup: (path: string, groupId: string | null) => void;
  onMoveBookmarkToNewGroup: (path: string) => void;
  onCopyPath: (path: string) => void;
  onOpenTerminal: (path: string) => void;
  onRevealInShell: (path: string) => void;
  onRemoveBookmark: (path: string) => void;
  onRenameGroup: (groupId: string, currentName: string) => void;
  onSortGroup: (groupId: string) => void;
  onToggleGroupCollapsed: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
}

export const BookmarkContextMenu: React.FC<BookmarkContextMenuProps> = ({
  menu,
  groups,
  onClose,
  onOpen,
  onOpenInNewTab,
  onRenameBookmark,
  onMoveBookmarkToGroup,
  onMoveBookmarkToNewGroup,
  onCopyPath,
  onOpenTerminal,
  onRevealInShell,
  onRemoveBookmark,
  onRenameGroup,
  onSortGroup,
  onToggleGroupCollapsed,
  onDeleteGroup,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: menu?.x ?? 0,
    top: menu?.y ?? 0,
  });

  useLayoutEffect(() => {
    if (!menu) return;
    const rect = menuRef.current?.getBoundingClientRect();
    const width = rect?.width || 210;
    const height = rect?.height || 260;
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const maxTop = Math.max(8, window.innerHeight - height - 8);
    setPos({
      left: Math.min(Math.max(8, menu.x), maxLeft),
      top: Math.min(Math.max(8, menu.y), maxTop),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const itemBtnClass =
    "w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div
      ref={menuRef}
      data-testid="bookmark-context-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 min-w-[205px] max-w-[260px] py-1 rounded-lg bg-slate-900 border border-slate-700/90 shadow-2xl shadow-black/60 select-none"
    >
      {menu.type === "bookmark" ? (
        <>
          <button
            type="button"
            data-testid="bookmark-ctx-open"
            onClick={() => {
              onOpen(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <FolderOpen size={13} className="text-accent-400 shrink-0" />
            <span className="truncate">{t.sidebar.bookmarkOpen}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-ctx-open-new-tab"
            onClick={() => {
              onOpenInNewTab(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <ExternalLink size={13} className="text-sky-400 shrink-0" />
            <span className="truncate">{t.sidebar.bookmarkOpenInNewTab}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-ctx-rename"
            onClick={() => {
              onRenameBookmark(menu.bookmark.path, menu.bookmark.label);
              onClose();
            }}
            className={itemBtnClass}
          >
            <Pencil size={13} className="text-amber-400 shrink-0" />
            <span className="truncate">{t.sidebar.renameBookmark}</span>
          </button>

          <div className="my-1 border-t border-slate-800" />
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {t.sidebar.moveToGroup}
          </div>
          {groups.map((g) => {
            const isCurrent = menu.bookmark.groupId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                data-testid={`bookmark-ctx-move-group-${g.id}`}
                onClick={() => {
                  onMoveBookmarkToGroup(menu.bookmark.path, g.id);
                  onClose();
                }}
                className={itemBtnClass}
              >
                <span className="w-3.5 shrink-0 flex items-center justify-center">
                  {isCurrent && <Check size={12} className="text-accent-400" />}
                </span>
                <span className="truncate">{g.name}</span>
              </button>
            );
          })}
          {menu.bookmark.groupId && (
            <button
              type="button"
              data-testid="bookmark-ctx-move-ungrouped"
              onClick={() => {
                onMoveBookmarkToGroup(menu.bookmark.path, null);
                onClose();
              }}
              className={itemBtnClass}
            >
              <span className="w-3.5 shrink-0" />
              <span className="truncate text-slate-300">
                {t.sidebar.ungrouped}
              </span>
            </button>
          )}
          <button
            type="button"
            data-testid="bookmark-ctx-move-new-group"
            onClick={() => {
              onMoveBookmarkToNewGroup(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <FolderPlus size={13} className="text-emerald-400 shrink-0" />
            <span className="truncate">{t.sidebar.newBookmarkGroup}</span>
          </button>

          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            data-testid="bookmark-ctx-copy-path"
            onClick={() => {
              onCopyPath(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <Copy size={13} className="text-slate-400 shrink-0" />
            <span className="truncate">{t.sidebar.bookmarkCopyPath}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-ctx-open-terminal"
            onClick={() => {
              onOpenTerminal(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <Terminal size={13} className="text-emerald-400 shrink-0" />
            <span className="truncate">{t.sidebar.bookmarkOpenTerminal}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-ctx-reveal"
            onClick={() => {
              onRevealInShell(menu.bookmark.path);
              onClose();
            }}
            className={itemBtnClass}
          >
            <FolderSearch size={13} className="text-cyan-400 shrink-0" />
            <span className="truncate">{t.sidebar.bookmarkRevealInShell}</span>
          </button>

          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            data-testid="bookmark-ctx-remove"
            onClick={() => {
              onRemoveBookmark(menu.bookmark.path);
              onClose();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
          >
            <Trash2 size={13} className="shrink-0" />
            <span className="truncate">{t.sidebar.removeBookmark}</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            data-testid="bookmark-group-ctx-rename"
            onClick={() => {
              onRenameGroup(menu.group.id, menu.group.name);
              onClose();
            }}
            className={itemBtnClass}
          >
            <Pencil size={13} className="text-amber-400 shrink-0" />
            <span className="truncate">{t.sidebar.renameBookmarkGroup}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-group-ctx-sort"
            disabled={menu.memberCount < 2}
            onClick={() => {
              onSortGroup(menu.group.id);
              onClose();
            }}
            className={itemBtnClass}
          >
            <ArrowDownAZ size={13} className="text-accent-400 shrink-0" />
            <span className="truncate">{t.sidebar.sortBookmarkGroupAZ}</span>
          </button>
          <button
            type="button"
            data-testid="bookmark-group-ctx-toggle"
            onClick={() => {
              onToggleGroupCollapsed(menu.group.id);
              onClose();
            }}
            className={itemBtnClass}
          >
            {menu.group.collapsed ? (
              <ChevronDown size={13} className="text-slate-400 shrink-0" />
            ) : (
              <ChevronRight size={13} className="text-slate-400 shrink-0" />
            )}
            <span className="truncate">
              {menu.group.collapsed
                ? t.sidebar.expandBlock
                : t.sidebar.collapseBlock}
            </span>
          </button>
          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            data-testid="bookmark-group-ctx-delete"
            onClick={() => {
              onDeleteGroup(menu.group.id);
              onClose();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
          >
            <Trash2 size={13} className="shrink-0" />
            <span className="truncate">{t.sidebar.deleteBookmarkGroup}</span>
          </button>
        </>
      )}
    </div>
  );
};
