import React, { useRef, useState } from "react";
import {
  Home,
  Monitor,
  FileText,
  Download,
  Image,
  Music,
  Film,
  FolderGit2,
  Bookmark,
  Trash2,
  ChevronDown,
  ChevronRight,
  GripVertical,
  PanelLeftClose,
  ArrowDownAZ,
  ArrowUpZA,
  Folder,
  FolderPlus,
  EyeOff,
} from "lucide-react";
import { apiOpenTerminal, apiRevealInShell } from "../api";
import { useAppStore } from "../store/useAppStore";
import { useTranslation } from "../i18n";
import {
  canSortAnyBookmarkSection,
  isBookmarksSortedAsc,
} from "../utils/bookmarks";
import { DEFAULT_SIDEBAR_WIDTH } from "../utils/sidebarLayout";
import {
  BookmarkContextMenu,
  type BookmarkContextMenuState,
} from "./BookmarkContextMenu";
import type { BookmarkItem, SystemLocations } from "../types";

interface SidebarProps {
  systemLocations: SystemLocations | null;
  onDropFilesToDir: (targetPath: string) => void;
}

const DRAG_THRESHOLD_PX = 4;

export const Sidebar: React.FC<SidebarProps> = ({
  systemLocations,
  onDropFilesToDir,
}) => {
  const { t, format } = useTranslation();
  const activePane = useAppStore((s) => s.activePane);
  const navigateTab = useAppStore((s) => s.navigateTab);
  const addTab = useAppStore((s) => s.addTab);
  const bookmarks = useAppStore((s) => s.bookmarks);
  const bookmarkGroups = useAppStore((s) => s.bookmarkGroups);
  const removeBookmark = useAppStore((s) => s.removeBookmark);
  const renameBookmark = useAppStore((s) => s.renameBookmark);
  const moveBookmarkToGroup = useAppStore((s) => s.moveBookmarkToGroup);
  const sortBookmarksAlphabetically = useAppStore(
    (s) => s.sortBookmarksAlphabetically
  );
  const sortBookmarkGroupAlphabetically = useAppStore(
    (s) => s.sortBookmarkGroupAlphabetically
  );
  const reorderBookmarks = useAppStore((s) => s.reorderBookmarks);
  const addBookmarkGroup = useAppStore((s) => s.addBookmarkGroup);
  const renameBookmarkGroup = useAppStore((s) => s.renameBookmarkGroup);
  const toggleBookmarkGroupCollapsed = useAppStore(
    (s) => s.toggleBookmarkGroupCollapsed
  );
  const deleteBookmarkGroup = useAppStore((s) => s.deleteBookmarkGroup);
  const reorderBookmarkGroups = useAppStore((s) => s.reorderBookmarkGroups);
  const setShowSidebar = useAppStore((s) => s.setShowSidebar);
  const showQuickAccess = useAppStore((s) => s.showQuickAccess);
  const setShowQuickAccess = useAppStore((s) => s.setShowQuickAccess);
  const quickAccessCollapsed = useAppStore((s) => s.quickAccessCollapsed);
  const toggleQuickAccessCollapsed = useAppStore(
    (s) => s.toggleQuickAccessCollapsed
  );
  const sidebarWidth = useAppStore((s) => s.sidebarWidth);
  const setSidebarWidth = useAppStore((s) => s.setSidebarWidth);

  const [draggingBookmarkPath, setDraggingBookmarkPath] = useState<
    string | null
  >(null);
  const [dragOverBookmarkTarget, setDragOverBookmarkTarget] = useState<
    | { type: "bookmark"; path: string }
    | { type: "group"; groupId: string }
    | { type: "ungrouped" }
    | null
  >(null);
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const [bookmarkContextMenu, setBookmarkContextMenu] =
    useState<BookmarkContextMenuState | null>(null);
  const [editingBookmarkPath, setEditingBookmarkPath] = useState<string | null>(
    null
  );
  const [editingBookmarkValue, setEditingBookmarkValue] = useState("");
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupValue, setEditingGroupValue] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [pendingMoveToNewGroupPath, setPendingMoveToNewGroupPath] = useState<
    string | null
  >(null);
  const justDraggedBookmarkRef = useRef(false);
  const justDraggedGroupRef = useRef(false);
  const bookmarkItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const bookmarkGroupHeaderRefs = useRef<Record<string, HTMLDivElement | null>>(
    {}
  );
  const ungroupDropZoneRef = useRef<HTMLDivElement | null>(null);

  const getSpecialLocationLabel = (id: string, fallbackLabel: string): string => {
    const map = t.sidebar.specialLocations as Record<string, string>;
    return map[id] || fallbackLabel;
  };

  const renderSpecialIcon = (icon: string) => {
    switch (icon) {
      case "home":
        return <Home size={13} className="text-accent-400 shrink-0" />;
      case "monitor":
        return <Monitor size={13} className="text-sky-400 shrink-0" />;
      case "file-text":
        return <FileText size={13} className="text-emerald-400 shrink-0" />;
      case "download":
        return <Download size={13} className="text-amber-400 shrink-0" />;
      case "image":
        return <Image size={13} className="text-purple-400 shrink-0" />;
      case "music":
        return <Music size={13} className="text-pink-400 shrink-0" />;
      case "film":
        return <Film size={13} className="text-rose-400 shrink-0" />;
      default:
        return <FolderGit2 size={13} className="text-cyan-400 shrink-0" />;
    }
  };

  const handleWidthResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const handleMouseMove = (moveEvent: MouseEvent) => {
      setSidebarWidth(startWidth + (moveEvent.clientX - startX));
    };
    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const resolveBookmarkDropTargetAtClientY = (
    clientY: number,
    orderedPaths: string[],
    groupIds: string[]
  ):
    | { type: "bookmark"; path: string }
    | { type: "group"; groupId: string }
    | { type: "ungrouped" }
    | null => {
    const ungroupEl = ungroupDropZoneRef.current;
    if (ungroupEl) {
      const rect = ungroupEl.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return { type: "ungrouped" };
      }
    }

    for (const gid of groupIds) {
      const el = bookmarkGroupHeaderRefs.current[gid];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return { type: "group", groupId: gid };
      }
    }

    let closestTarget:
      | { type: "bookmark"; path: string }
      | { type: "group"; groupId: string }
      | { type: "ungrouped" }
      | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;

    for (const path of orderedPaths) {
      const el = bookmarkItemRefs.current[path];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) continue;
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return { type: "bookmark", path };
      }
      const centerY = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(clientY - centerY);
      if (dist < closestDistance) {
        closestDistance = dist;
        closestTarget = { type: "bookmark", path };
      }
    }

    for (const gid of groupIds) {
      const el = bookmarkGroupHeaderRefs.current[gid];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) continue;
      const centerY = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(clientY - centerY);
      if (dist < closestDistance) {
        closestDistance = dist;
        closestTarget = { type: "group", groupId: gid };
      }
    }

    if (ungroupEl) {
      const rect = ungroupEl.getBoundingClientRect();
      if (rect.height > 0 || rect.width > 0) {
        const centerY = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(clientY - centerY);
        if (dist < closestDistance) {
          closestTarget = { type: "ungrouped" };
        }
      }
    }

    return closestTarget;
  };

  const handleBookmarkDragMouseDown = (
    bookmarkPath: string,
    e: React.MouseEvent
  ) => {
    if (e.button === 1) {
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || editingBookmarkPath === bookmarkPath) return;
    const state = useAppStore.getState();
    const orderedPaths = state.bookmarks.map((b) => b.path);
    const groupIds = state.bookmarkGroups.map((g) => g.id);
    if (orderedPaths.length < 2 && groupIds.length === 0) return;

    const startY = e.clientY;
    let hasDragged = false;
    let currentTarget:
      | { type: "bookmark"; path: string }
      | { type: "group"; groupId: string }
      | { type: "ungrouped" }
      | null = null;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!hasDragged) {
        if (Math.abs(moveEvent.clientY - startY) < DRAG_THRESHOLD_PX) {
          return;
        }
        hasDragged = true;
        justDraggedBookmarkRef.current = true;
        setDraggingBookmarkPath(bookmarkPath);
        document.body.style.cursor = "grabbing";
      }

      const target = resolveBookmarkDropTargetAtClientY(
        moveEvent.clientY,
        orderedPaths,
        groupIds
      );
      currentTarget = target;
      setDragOverBookmarkTarget(target);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";

      if (hasDragged) {
        if (currentTarget) {
          if (
            currentTarget.type === "bookmark" &&
            currentTarget.path !== bookmarkPath
          ) {
            reorderBookmarks(bookmarkPath, currentTarget.path);
          } else if (currentTarget.type === "group") {
            moveBookmarkToGroup(bookmarkPath, currentTarget.groupId);
          } else if (currentTarget.type === "ungrouped") {
            moveBookmarkToGroup(bookmarkPath, null);
          }
        }
        setDraggingBookmarkPath(null);
        setDragOverBookmarkTarget(null);
        setTimeout(() => {
          justDraggedBookmarkRef.current = false;
        }, 0);
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const resolveGroupAtClientY = (
    clientY: number,
    groupIds: string[]
  ): string | null => {
    if (groupIds.length === 0) return null;
    let closestId: string = groupIds[0];
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const gid of groupIds) {
      const el = bookmarkGroupHeaderRefs.current[gid];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return gid;
      }
      const centerY = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(clientY - centerY);
      if (dist < closestDistance) {
        closestDistance = dist;
        closestId = gid;
      }
    }
    return closestId;
  };

  const handleBookmarkGroupDragMouseDown = (
    groupId: string,
    e: React.MouseEvent
  ) => {
    if (e.button !== 0 || editingGroupId === groupId) return;
    const groupIds = useAppStore.getState().bookmarkGroups.map((g) => g.id);
    if (groupIds.length < 2) return;

    const startY = e.clientY;
    let hasDragged = false;
    let currentTargetGroupId: string | null = null;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!hasDragged) {
        if (Math.abs(moveEvent.clientY - startY) < DRAG_THRESHOLD_PX) {
          return;
        }
        hasDragged = true;
        justDraggedGroupRef.current = true;
        setDraggingGroupId(groupId);
        document.body.style.cursor = "grabbing";
      }

      const targetId = resolveGroupAtClientY(moveEvent.clientY, groupIds);
      if (targetId !== currentTargetGroupId) {
        currentTargetGroupId = targetId;
        setDragOverGroupId(targetId);
      }
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";

      if (hasDragged) {
        if (currentTargetGroupId && currentTargetGroupId !== groupId) {
          reorderBookmarkGroups(groupId, currentTargetGroupId);
        }
        setDraggingGroupId(null);
        setDragOverGroupId(null);
        setTimeout(() => {
          justDraggedGroupRef.current = false;
        }, 0);
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const commitNewGroup = () => {
    const trimmed = newGroupName.trim();
    const movePath = pendingMoveToNewGroupPath;
    setCreatingGroup(false);
    setNewGroupName("");
    setPendingMoveToNewGroupPath(null);
    if (!trimmed) return;
    const newId = addBookmarkGroup(trimmed);
    if (newId && movePath) {
      moveBookmarkToGroup(movePath, newId);
    }
  };

  const commitBookmarkRename = () => {
    if (editingBookmarkPath) {
      const trimmed = editingBookmarkValue.trim();
      if (trimmed) {
        renameBookmark(editingBookmarkPath, trimmed);
      }
    }
    setEditingBookmarkPath(null);
    setEditingBookmarkValue("");
  };

  const commitGroupRename = () => {
    if (editingGroupId) {
      const trimmed = editingGroupValue.trim();
      if (trimmed) {
        renameBookmarkGroup(editingGroupId, trimmed);
      }
    }
    setEditingGroupId(null);
    setEditingGroupValue("");
  };

  const handleCopyBookmarkPath = (path: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(path).catch(() => {});
    }
  };

  const draggingBookmarkIndex = draggingBookmarkPath
    ? bookmarks.findIndex((b) => b.path === draggingBookmarkPath)
    : -1;
  const draggingBookmarkItem =
    draggingBookmarkIndex >= 0 ? bookmarks[draggingBookmarkIndex] : null;
  const ungroupedBookmarks = bookmarks.filter((b) => !b.groupId);
  const canDragBookmark = bookmarks.length > 1 || bookmarkGroups.length > 0;
  const draggingGroupIndex = draggingGroupId
    ? bookmarkGroups.findIndex((g) => g.id === draggingGroupId)
    : -1;
  const specialLocations = systemLocations?.specialLocations || [];
  const isSortedAsc = isBookmarksSortedAsc(bookmarks);

  const renderBookmarkRow = (
    bm: BookmarkItem,
    visualIndex: number,
    indented = false
  ) => {
    const globalIndex = bookmarks.findIndex((item) => item.path === bm.path);
    const isDraggingBookmark = draggingBookmarkPath === bm.path;
    const isBookmarkDropTarget =
      dragOverBookmarkTarget?.type === "bookmark" &&
      dragOverBookmarkTarget.path === bm.path &&
      draggingBookmarkPath !== null &&
      draggingBookmarkPath !== bm.path;
    const bookmarkDropIndicatorClass = isBookmarkDropTarget
      ? draggingBookmarkIndex > globalIndex
        ? "border-t-2 border-t-accent-400 bg-accent-500/10"
        : "border-b-2 border-b-accent-400 bg-accent-500/10"
      : "";
    const isEditing = editingBookmarkPath === bm.path;

    return (
      <div
        key={bm.path}
        ref={(el) => {
          bookmarkItemRefs.current[bm.path] = el;
        }}
        data-testid={`sidebar-bookmark-item-${visualIndex}`}
        data-bookmark-path={bm.path}
        data-drop-folder-path={bm.path}
        onMouseDown={(e) => handleBookmarkDragMouseDown(bm.path, e)}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            addTab(activePane, bm.path);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setBookmarkContextMenu({
            type: "bookmark",
            x: e.clientX,
            y: e.clientY,
            bookmark: bm,
          });
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onDropFilesToDir(bm.path);
        }}
        className={`group flex items-center justify-between gap-1 ${
          indented ? "pl-3.5 pr-1.5" : "px-1.5"
        } py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors ${
          canDragBookmark && !isEditing
            ? "cursor-grab active:cursor-grabbing"
            : ""
        } ${isDraggingBookmark ? "opacity-45 bg-accent-500/5" : ""} ${bookmarkDropIndicatorClass}`}
      >
        <GripVertical
          size={11}
          className={`shrink-0 transition-opacity ${
            canDragBookmark && !isEditing
              ? "text-slate-600 opacity-0 group-hover:opacity-100"
              : "opacity-0 pointer-events-none"
          }`}
        />
        {isEditing ? (
          <div
            className="flex items-center gap-1.5 min-w-0 flex-1"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <Bookmark size={13} className="text-amber-400 shrink-0" />
            <input
              type="text"
              data-testid="sidebar-rename-bookmark-input"
              value={editingBookmarkValue}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setEditingBookmarkValue(e.target.value)}
              onBlur={commitBookmarkRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitBookmarkRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingBookmarkPath(null);
                  setEditingBookmarkValue("");
                }
              }}
              className="w-full min-w-0 px-1.5 py-0.5 text-xs rounded bg-slate-950 border border-accent-500 text-slate-100 outline-none"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              if (justDraggedBookmarkRef.current) return;
              if (e.ctrlKey || e.metaKey) {
                addTab(activePane, bm.path);
              } else {
                navigateTab(activePane, bm.path);
              }
            }}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
            title={
              canDragBookmark
                ? `${bm.path} — ${t.sidebar.dragBookmarkToReorder}`
                : bm.path
            }
          >
            <Bookmark size={13} className="text-amber-400 shrink-0" />
            <span className="truncate">{bm.label}</span>
          </button>
        )}
        {!isEditing && (
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => removeBookmark(bm.path)}
            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400 shrink-0"
            title={t.sidebar.removeBookmark}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    );
  };

  let runningIndex = 0;

  return (
    <aside
      data-testid="sidebar"
      style={{ width: sidebarWidth }}
      className="relative border-r border-slate-800 bg-slate-900/80 flex flex-col select-none shrink-0 text-xs"
    >
      {/* Unified Bookmarks Sidebar Header */}
      <div className="px-2.5 pt-2 pb-1.5 flex items-center justify-between border-b border-slate-800/70">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate px-0.5">
          <Bookmark size={11} className="text-amber-400 shrink-0" />
          <span className="truncate">{t.sidebar.bookmarks}</span>
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="sidebar-toggle-quick-access"
            onClick={() => setShowQuickAccess(!showQuickAccess)}
            className={`p-1 rounded transition-colors ${
              showQuickAccess
                ? "text-accent-400 bg-accent-600/15 hover:bg-accent-600/25"
                : "text-slate-500 hover:text-slate-200 hover:bg-slate-800"
            }`}
            title={
              showQuickAccess
                ? t.sidebar.hideQuickAccess
                : t.sidebar.showQuickAccess
            }
            aria-label={
              showQuickAccess
                ? t.sidebar.hideQuickAccess
                : t.sidebar.showQuickAccess
            }
          >
            <Home size={12} />
          </button>
          <button
            type="button"
            data-testid="sidebar-add-bookmark-group"
            onClick={() => {
              setPendingMoveToNewGroupPath(null);
              setNewGroupName("");
              setCreatingGroup(true);
            }}
            className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            title={t.sidebar.newBookmarkGroup}
            aria-label={t.sidebar.newBookmarkGroup}
          >
            <FolderPlus size={12} />
          </button>
          <button
            type="button"
            data-testid="sidebar-sort-bookmarks"
            onClick={() => sortBookmarksAlphabetically()}
            disabled={!canSortAnyBookmarkSection(bookmarks)}
            className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
            title={
              isSortedAsc ? t.sidebar.sortBookmarksZA : t.sidebar.sortBookmarksAZ
            }
            aria-label={
              isSortedAsc ? t.sidebar.sortBookmarksZA : t.sidebar.sortBookmarksAZ
            }
          >
            {isSortedAsc ? <ArrowUpZA size={12} /> : <ArrowDownAZ size={12} />}
          </button>
          <button
            type="button"
            data-testid="sidebar-close-panel"
            onClick={() => setShowSidebar(false)}
            className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            title={t.sidebar.closeSidebar}
            aria-label={t.sidebar.closeSidebar}
          >
            <PanelLeftClose size={12} />
          </button>
        </div>
      </div>

      {/* Unified Scrollable Bookmarks + Dynamic Quick Access List */}
      <div
        className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-1.5"
        data-testid="sidebar-bookmarks-list"
      >
        {/* Dynamic System Quick Access Group (1a) */}
        {showQuickAccess && specialLocations.length > 0 && (
          <div
            data-testid="sidebar-quick-access-group"
            className="space-y-0.5 pb-1.5 border-b border-slate-800/60"
          >
            <div
              data-testid="sidebar-quick-access-header"
              className="group/qa flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-slate-300 hover:bg-slate-800/80 transition-colors"
            >
              <button
                type="button"
                data-testid="sidebar-quick-access-toggle"
                onClick={toggleQuickAccessCollapsed}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
              >
                {quickAccessCollapsed ? (
                  <ChevronRight size={11} className="text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown size={11} className="text-slate-500 shrink-0" />
                )}
                <Home size={12} className="text-accent-400 shrink-0" />
                <span className="truncate font-medium text-[11px] text-slate-200">
                  {t.sidebar.quickAccess}
                </span>
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                <span className="text-[10px] font-mono text-slate-500 px-1">
                  {specialLocations.length}
                </span>
                <button
                  type="button"
                  data-testid="sidebar-hide-quick-access"
                  onClick={() => setShowQuickAccess(false)}
                  className="opacity-0 group-hover/qa:opacity-100 p-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-all"
                  title={t.sidebar.hideQuickAccess}
                  aria-label={t.sidebar.hideQuickAccess}
                >
                  <EyeOff size={11} />
                </button>
              </div>
            </div>

            {!quickAccessCollapsed && (
              <div
                data-testid="sidebar-quick-access-content"
                className="space-y-0.5"
              >
                {specialLocations.map((loc) => (
                  <button
                    key={loc.id}
                    data-drop-folder-path={loc.path}
                    type="button"
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey) {
                        addTab(activePane, loc.path);
                      } else {
                        navigateTab(activePane, loc.path);
                      }
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                      }
                    }}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        addTab(activePane, loc.path);
                      }
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      onDropFilesToDir(loc.path);
                    }}
                    className="w-full flex items-center gap-2 pl-5 pr-2 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors text-left"
                    title={format(t.sidebar.ctrlClickNewTab, { path: loc.path })}
                  >
                    {renderSpecialIcon(loc.icon)}
                    <span className="truncate">
                      {getSpecialLocationLabel(loc.id, loc.label)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline New Group Creator */}
        {creatingGroup && (
          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-950/80 border border-accent-500/70"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <FolderPlus size={12} className="text-accent-400 shrink-0" />
            <input
              type="text"
              data-testid="sidebar-new-group-input"
              value={newGroupName}
              placeholder={t.sidebar.newBookmarkGroupPlaceholder}
              autoFocus
              onChange={(e) => setNewGroupName(e.target.value)}
              onBlur={commitNewGroup}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitNewGroup();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setCreatingGroup(false);
                  setNewGroupName("");
                  setPendingMoveToNewGroupPath(null);
                }
              }}
              className="w-full min-w-0 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 outline-none"
            />
          </div>
        )}

        {/* 1-Level Collapsible User Bookmark Groups */}
        {bookmarkGroups.map((group, gIdx) => {
          const members = bookmarks.filter((b) => b.groupId === group.id);
          const isGroupDropForBookmark =
            dragOverBookmarkTarget?.type === "group" &&
            dragOverBookmarkTarget.groupId === group.id &&
            draggingBookmarkPath !== null;
          const isDraggingThisGroup = draggingGroupId === group.id;
          const isGroupReorderTarget =
            dragOverGroupId === group.id &&
            draggingGroupId !== null &&
            draggingGroupId !== group.id;
          const groupReorderClass = isGroupReorderTarget
            ? draggingGroupIndex > gIdx
              ? "border-t-2 border-t-accent-400 bg-accent-500/10"
              : "border-b-2 border-b-accent-400 bg-accent-500/10"
            : "";
          const isEditingGroup = editingGroupId === group.id;

          return (
            <div
              key={group.id}
              data-testid={`sidebar-bookmark-group-${group.id}`}
              className="space-y-0.5"
            >
              <div
                ref={(el) => {
                  bookmarkGroupHeaderRefs.current[group.id] = el;
                }}
                data-testid={`sidebar-bookmark-group-header-${group.id}`}
                data-bookmark-group-id={group.id}
                onMouseDown={(e) => handleBookmarkGroupDragMouseDown(group.id, e)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setBookmarkContextMenu({
                    type: "group",
                    x: e.clientX,
                    y: e.clientY,
                    group,
                    memberCount: members.length,
                  });
                }}
                className={`group/bmgroup flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-slate-300 hover:bg-slate-800/80 transition-colors ${
                  bookmarkGroups.length > 1 && !isEditingGroup
                    ? "cursor-grab active:cursor-grabbing"
                    : ""
                } ${isDraggingThisGroup ? "opacity-45" : ""} ${
                  isGroupDropForBookmark
                    ? "ring-1 ring-accent-400 bg-accent-500/15"
                    : ""
                } ${groupReorderClass}`}
              >
                {isEditingGroup ? (
                  <div
                    className="flex items-center gap-1.5 min-w-0 flex-1"
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <Folder size={12} className="text-accent-400 shrink-0" />
                    <input
                      type="text"
                      data-testid={`sidebar-rename-group-input-${group.id}`}
                      value={editingGroupValue}
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setEditingGroupValue(e.target.value)}
                      onBlur={commitGroupRename}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitGroupRename();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingGroupId(null);
                          setEditingGroupValue("");
                        }
                      }}
                      className="w-full min-w-0 px-1.5 py-0.5 text-xs rounded bg-slate-950 border border-accent-500 text-slate-100 outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid={`sidebar-bookmark-group-toggle-${group.id}`}
                    onClick={() => {
                      if (justDraggedGroupRef.current) return;
                      toggleBookmarkGroupCollapsed(group.id);
                    }}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                  >
                    {group.collapsed ? (
                      <ChevronRight
                        size={11}
                        className="text-slate-500 shrink-0"
                      />
                    ) : (
                      <ChevronDown
                        size={11}
                        className="text-slate-500 shrink-0"
                      />
                    )}
                    <Folder size={12} className="text-accent-400 shrink-0" />
                    <span className="truncate font-medium text-[11px] text-slate-200">
                      {group.name}
                    </span>
                  </button>
                )}
                <span className="text-[10px] font-mono text-slate-500 shrink-0 px-1">
                  {members.length}
                </span>
              </div>

              {!group.collapsed && (
                <div className="space-y-0.5">
                  {members.length === 0 ? (
                    <div className="pl-5 pr-2 py-1 text-[10px] text-slate-500 italic">
                      {t.sidebar.emptyBookmarkGroup}
                    </div>
                  ) : (
                    members.map((bm) =>
                      renderBookmarkRow(bm, runningIndex++, true)
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Ungrouped User Bookmarks */}
        {ungroupedBookmarks.length > 0 ? (
          <div
            className={`space-y-0.5 ${
              bookmarkGroups.length > 0
                ? "pt-1 border-t border-slate-800/60"
                : ""
            }`}
          >
            {ungroupedBookmarks.map((bm) =>
              renderBookmarkRow(bm, runningIndex++, false)
            )}
          </div>
        ) : (
          bookmarks.length === 0 &&
          bookmarkGroups.length === 0 &&
          !creatingGroup && (
            <div className="px-2.5 py-2 text-[11px] text-slate-500 italic">
              {t.sidebar.noBookmarks}
            </div>
          )
        )}

        {/* Drop-to-Ungroup Zone when dragging a grouped bookmark and ungrouped is empty */}
        {draggingBookmarkItem?.groupId && ungroupedBookmarks.length === 0 && (
          <div
            ref={ungroupDropZoneRef}
            data-testid="sidebar-bookmark-ungroup-dropzone"
            className={`px-2 py-1.5 rounded-md border border-dashed text-[11px] text-center transition-colors ${
              dragOverBookmarkTarget?.type === "ungrouped"
                ? "border-accent-400 bg-accent-500/15 text-accent-200"
                : "border-slate-700 text-slate-500"
            }`}
          >
            {t.sidebar.dropToUngroup}
          </div>
        )}
      </div>

      {/* Right-Edge Horizontal Resize Handle */}
      <div
        data-testid="sidebar-width-resize-handle"
        onMouseDown={handleWidthResizeMouseDown}
        onDoubleClick={() => setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
        title={t.sidebar.resizeWidthTooltip}
        className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-accent-500/50 active:bg-accent-500 transition-colors z-10"
      />

      {/* Bookmark & Group Context Menu */}
      <BookmarkContextMenu
        menu={bookmarkContextMenu}
        groups={bookmarkGroups}
        onClose={() => setBookmarkContextMenu(null)}
        onOpen={(path) => navigateTab(activePane, path)}
        onOpenInNewTab={(path) => addTab(activePane, path)}
        onRenameBookmark={(path, currentLabel) => {
          setEditingBookmarkPath(path);
          setEditingBookmarkValue(currentLabel);
        }}
        onMoveBookmarkToGroup={(path, groupId) =>
          moveBookmarkToGroup(path, groupId)
        }
        onMoveBookmarkToNewGroup={(path) => {
          setPendingMoveToNewGroupPath(path);
          setNewGroupName("");
          setCreatingGroup(true);
        }}
        onCopyPath={handleCopyBookmarkPath}
        onOpenTerminal={(path) => {
          apiOpenTerminal(path).catch(console.error);
        }}
        onRevealInShell={(path) => {
          apiRevealInShell(path).catch(console.error);
        }}
        onRemoveBookmark={(path) => removeBookmark(path)}
        onRenameGroup={(groupId, currentName) => {
          setEditingGroupId(groupId);
          setEditingGroupValue(currentName);
        }}
        onSortGroup={(groupId) => sortBookmarkGroupAlphabetically(groupId)}
        onToggleGroupCollapsed={(groupId) =>
          toggleBookmarkGroupCollapsed(groupId)
        }
        onDeleteGroup={(groupId) => deleteBookmarkGroup(groupId)}
      />
    </aside>
  );
};
