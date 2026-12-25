import React, { useMemo } from "react";
import { HardDrive, RefreshCw } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { translations, useTranslation } from "../i18n";
import { formatBytes } from "../utils/formatters";
import type { SystemLocations, VolumeInfo } from "../types";

interface DriveBarProps {
  systemLocations: SystemLocations | null;
  onDropFilesToDir: (targetPath: string) => void;
  onRefreshDrives?: () => void;
  refreshingDrives?: boolean;
}

export const DriveBar: React.FC<DriveBarProps> = ({
  systemLocations,
  onDropFilesToDir,
  onRefreshDrives,
  refreshingDrives = false,
}) => {
  const { t, format } = useTranslation();
  const activePane = useAppStore((s) => s.activePane);
  const panes = useAppStore((s) => s.panes);
  const navigateTab = useAppStore((s) => s.navigateTab);
  const addTab = useAppStore((s) => s.addTab);

  const activeTabPath = useMemo(() => {
    const paneState = panes[activePane];
    const tab = paneState?.tabs.find((item) => item.id === paneState.activeTabId);
    return (tab?.path || "").replace(/\\/g, "/").toLowerCase();
  }, [panes, activePane]);

  const sortedVolumes = useMemo(() => {
    return [...(systemLocations?.volumes || [])].sort((a, b) =>
      a.mountPoint.localeCompare(b.mountPoint, undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [systemLocations?.volumes]);

  const getVolumeDisplayName = (vol: VolumeInfo): string => {
    const localDiskMatch = vol.name.match(/^([A-Za-z]:)\s*\((.+)\)$/);
    if (
      localDiskMatch &&
      (localDiskMatch[2] === translations.en.sidebar.localDisk ||
        localDiskMatch[2] === translations["zh-TW"].sidebar.localDisk)
    ) {
      return `${localDiskMatch[1]} (${t.sidebar.localDisk})`;
    }
    return vol.name;
  };

  const isVolumeActive = (mountPoint: string): boolean => {
    const normMount = mountPoint.replace(/\\/g, "/").toLowerCase();
    if (!normMount || !activeTabPath) return false;
    if (normMount === "/") {
      return activeTabPath.startsWith("/");
    }
    const withSlash = normMount.endsWith("/") ? normMount : `${normMount}/`;
    const tabWithSlash = activeTabPath.endsWith("/")
      ? activeTabPath
      : `${activeTabPath}/`;
    return tabWithSlash.startsWith(withSlash);
  };

  return (
    <div
      data-testid="drive-bar"
      className="flex items-center justify-between gap-2 px-2 py-1 border-b border-slate-800 bg-slate-900/95 select-none shrink-0 text-xs"
    >
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
        {sortedVolumes.map((vol) => {
          const used = Math.max(0, vol.totalSpace - vol.availableSpace);
          const pct =
            vol.totalSpace > 0
              ? Math.min(100, Math.round((used / vol.totalSpace) * 100))
              : 0;
          const displayName = getVolumeDisplayName(vol);
          const isActive = isVolumeActive(vol.mountPoint);
          const tooltip = [
            displayName,
            `${format(t.sidebar.freeSpace, {
              size: formatBytes(vol.availableSpace),
            })} / ${format(t.sidebar.totalSpace, {
              size: formatBytes(vol.totalSpace),
            })} (${pct}%)`,
            format(t.sidebar.ctrlClickNewTab, { path: vol.mountPoint }),
          ].join(" — ");

          return (
            <button
              key={vol.mountPoint}
              type="button"
              data-testid={`drive-bar-item-${vol.mountPoint}`}
              data-drop-folder-path={vol.mountPoint}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  addTab(activePane, vol.mountPoint);
                } else {
                  navigateTab(activePane, vol.mountPoint);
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
                  addTab(activePane, vol.mountPoint);
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                onDropFilesToDir(vol.mountPoint);
              }}
              title={tooltip}
              className={`relative overflow-hidden flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors shrink-0 ${
                isActive
                  ? "bg-accent-600/20 border-accent-500/60 text-white"
                  : "bg-slate-950/70 border-slate-800/90 text-slate-300 hover:bg-slate-800 hover:border-slate-700 hover:text-white"
              }`}
            >
              <HardDrive
                size={12}
                className={
                  isActive ? "text-accent-300 shrink-0" : "text-accent-400 shrink-0"
                }
              />
              <span className="font-medium truncate max-w-[140px]">
                {displayName}
              </span>
              <span className="text-[10px] text-slate-400 font-mono shrink-0">
                {format(t.sidebar.freeSpace, {
                  size: formatBytes(vol.availableSpace),
                })}
              </span>
              {/* Subtle 2px bottom capacity bar */}
              <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-slate-800/90">
                <span
                  style={{ width: `${pct}%` }}
                  className={`block h-full ${
                    pct > 85 ? "bg-rose-500" : "bg-accent-500/80"
                  }`}
                />
              </span>
            </button>
          );
        })}
      </div>

      {onRefreshDrives && (
        <button
          type="button"
          data-testid="drive-bar-refresh"
          onClick={onRefreshDrives}
          disabled={refreshingDrives}
          className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors disabled:opacity-50 shrink-0"
          title={t.sidebar.refreshDrives}
          aria-label={t.sidebar.refreshDrives}
        >
          <RefreshCw
            size={12}
            className={refreshingDrives ? "animate-spin text-accent-400" : ""}
          />
        </button>
      )}
    </div>
  );
};
