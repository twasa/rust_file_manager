import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Type,
  Keyboard,
  X,
  RotateCcw,
  ShieldCheck,
  Check,
  FileJson,
  Download,
  Upload,
  ExternalLink,
  TerminalSquare,
  RefreshCw,
  Trash2,
  Boxes,
  History,
  Sun,
  Moon,
  Monitor,
  Palette,
} from "lucide-react";
import {
  apiClearLogs,
  apiExportConfigWithDialog,
  apiGetDefaultConfigPath,
  apiGetLogFilePath,
  apiImportConfigWithDialog,
  apiOpenPluginsDir,
  apiReadLogs,
  apiRevealInShell,
  apiSetLogFormat,
  apiSetLogLevel,
  isTauriRuntime,
} from "../api";
import {
  AVAILABLE_FONTS,
  useAppStore,
  flushAutoSave,
  saveSettingsToFile,
} from "../store/useAppStore";
import {
  ACCENT_PRESETS,
  COLOR_PRESETS,
  isAccentPresetId,
  resolveAccentHex,
} from "../theme/presets";
import { useResolvedTheme } from "../theme/useResolvedTheme";
import { useTranslation } from "../i18n";
import { formatBytes, keyboardEventToCombo } from "../utils/formatters";
import { normalizeExtensionList } from "../utils/previewPolicy";
import { pluginRegistry } from "../plugins/registry";
import {
  installExternalPluginFromDialog,
  reloadExternalPlugins,
  uninstallExternalPlugin,
  useExternalPluginScanResult,
} from "../plugins/externalHost";
import type {
  ColorPresetId,
  ConflictStrategy,
  LogFormat,
  LogLevel,
  ShortcutActionId,
  StructuredLogRecord,
} from "../types";

interface SettingsModalProps {
  visible: boolean;
  initialTab?:
    | "appearance"
    | "shortcuts"
    | "queue"
    | "plugins"
    | "config"
    | "logs";
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

const FONT_I18N_KEYS: Array<keyof ReturnType<typeof useTranslation>["t"]["fonts"]> = [
  "systemUi",
  "microsoftJhengHei",
  "inter",
  "jetbrainsMono",
  "cascadiaCode",
  "consolas",
];

const BUILTIN_PLUGIN_I18N_MAP: Record<
  string,
  "image" | "media" | "markdown" | "code" | "pdf" | "archiveImages"
> = {
  "builtin.image": "image",
  "builtin.media": "media",
  "builtin.markdown": "markdown",
  "builtin.code": "code",
  "rfm.preview.pdf": "pdf",
  "rfm.preview.archive-images": "archiveImages",
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  initialTab = "appearance",
  onClose,
  onNotify,
}) => {
  const { t, format, currentLanguageSetting, setLanguage, effectiveLanguage } =
    useTranslation();
  const [activeTab, setActiveTab] = useState<
    "appearance" | "shortcuts" | "queue" | "plugins" | "config" | "logs"
  >(initialTab);
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [customFontInput, setCustomFontInput] = useState("");
  const [allowedExtInput, setAllowedExtInput] = useState("");
  const [excludedExtInput, setExcludedExtInput] = useState("");
  const [configPathInput, setConfigPathInput] = useState("");
  const [configStatusMsg, setConfigStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const [logFilePath, setLogFilePath] = useState("");
  const [logRecords, setLogRecords] = useState<StructuredLogRecord[]>([]);
  const [logLevelFilter, setLogLevelFilter] = useState<string>("ALL");
  const [loadingLogs, setLoadingLogs] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fontSettings = useAppStore((s) => s.fontSettings);
  const updateFontSettings = useAppStore((s) => s.updateFontSettings);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const colorPreset = useAppStore((s) => s.colorPreset);
  const setColorPreset = useAppStore((s) => s.setColorPreset);
  const accentColor = useAppStore((s) => s.accentColor);
  const setAccentColor = useAppStore((s) => s.setAccentColor);
  const resetColorStyle = useAppStore((s) => s.resetColorStyle);
  const resolvedTheme = useResolvedTheme(theme);
  const isCustomAccent = !isAccentPresetId(accentColor);
  const currentAccentHex = resolveAccentHex(accentColor);

  const COLOR_PRESET_LABELS: Record<ColorPresetId, string> = {
    slate: t.settings.theme.presets.slate,
    neutral: t.settings.theme.presets.neutral,
    nord: t.settings.theme.presets.nord,
    "tokyo-night": t.settings.theme.presets.tokyoNight,
    solarized: t.settings.theme.presets.solarized,
    catppuccin: t.settings.theme.presets.catppuccin,
    dracula: t.settings.theme.presets.dracula,
    synthwave: t.settings.theme.presets.synthwave,
    everforest: t.settings.theme.presets.everforest,
    gruvbox: t.settings.theme.presets.gruvbox,
    "rose-pine": t.settings.theme.presets.rosePine,
    "high-contrast": t.settings.theme.presets.highContrast,
  };
  const keybindings = useAppStore((s) => s.keybindings);
  const updateKeybinding = useAppStore((s) => s.updateKeybinding);
  const resetKeybindings = useAppStore((s) => s.resetKeybindings);
  const resetToFactoryDefaults = useAppStore((s) => s.resetToFactoryDefaults);
  const clearAllTabHistory = useAppStore((s) => s.clearAllTabHistory);
  const conflictStrategy = useAppStore((s) => s.conflictStrategy);
  const setConflictStrategy = useAppStore((s) => s.setConflictStrategy);
  const confirmDelete = useAppStore((s) => s.confirmDelete);
  const setConfirmDelete = useAppStore((s) => s.setConfirmDelete);
  const queueRetention = useAppStore((s) => s.queueRetention);
  const updateQueueRetention = useAppStore((s) => s.updateQueueRetention);
  const logFormat = useAppStore((s) => s.logFormat);
  const setLogFormat = useAppStore((s) => s.setLogFormat);
  const logLevel = useAppStore((s) => s.logLevel);
  const setLogLevel = useAppStore((s) => s.setLogLevel);
  const exportConfigJson = useAppStore((s) => s.exportConfigJson);
  const importConfigJson = useAppStore((s) => s.importConfigJson);
  const pluginsConfig = useAppStore((s) => s.pluginsConfig);
  const setPluginEnabled = useAppStore((s) => s.setPluginEnabled);
  const pluginRegistryVersion = useSyncExternalStore(
    pluginRegistry.subscribe,
    pluginRegistry.getVersion
  );
  const externalPluginScan = useExternalPluginScanResult();
  const [reloadingPlugins, setReloadingPlugins] = useState(false);
  const [installingPlugin, setInstallingPlugin] = useState(false);
  const [uninstallingPluginId, setUninstallingPluginId] = useState<string | null>(
    null
  );
  const maxPreviewSizeBytes = useAppStore((s) => s.maxPreviewSizeBytes);
  const setMaxPreviewSizeBytes = useAppStore((s) => s.setMaxPreviewSizeBytes);
  const previewAllowedExtensions = useAppStore(
    (s) => s.previewAllowedExtensions
  );
  const previewExcludedExtensions = useAppStore(
    (s) => s.previewExcludedExtensions
  );
  const addPreviewAllowedExtension = useAppStore(
    (s) => s.addPreviewAllowedExtension
  );
  const removePreviewAllowedExtension = useAppStore(
    (s) => s.removePreviewAllowedExtension
  );
  const addPreviewExcludedExtension = useAppStore(
    (s) => s.addPreviewExcludedExtension
  );
  const removePreviewExcludedExtension = useAppStore(
    (s) => s.removePreviewExcludedExtension
  );

  const handleCommitAllowedExt = () => {
    const parsed = normalizeExtensionList(allowedExtInput);
    for (const ext of parsed) {
      addPreviewAllowedExtension(ext);
    }
    setAllowedExtInput("");
  };

  const handleCommitExcludedExt = () => {
    const parsed = normalizeExtensionList(excludedExtInput);
    for (const ext of parsed) {
      addPreviewExcludedExtension(ext);
    }
    setExcludedExtInput("");
  };

  const refreshLogs = async () => {
    setLoadingLogs(true);
    try {
      const [p, records] = await Promise.all([
        apiGetLogFilePath(),
        apiReadLogs(250),
      ]);
      setLogFilePath(p);
      setLogRecords(records.reverse());
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (visible) {
      setConfigStatusMsg(null);
      setConfirmResetAll(false);
      apiGetDefaultConfigPath()
        .then((p) => {
          setConfigPathInput((prev) => prev || p);
        })
        .catch(console.error);
      refreshLogs();
    }
  }, [visible]);

  if (!visible) return null;

  const handleClose = () => {
    flushAutoSave();
    onClose();
  };

  const handleExportConfig = async () => {
    try {
      await saveSettingsToFile();
      const jsonStr = exportConfigJson();
      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const defaultFilename = `rfm-settings-${dateTag}.json`;
      const savedPath = await apiExportConfigWithDialog(
        jsonStr,
        defaultFilename
      );
      if (!savedPath) return;
      setConfigStatusMsg({
        type: "ok",
        text: format(t.settings.config.exportSuccess, { path: savedPath }),
      });
      onNotify?.(format(t.toasts.configExported, { path: savedPath }));
    } catch (err) {
      setConfigStatusMsg({
        type: "err",
        text: format(t.settings.config.exportFailed, { error: String(err) }),
      });
    }
  };

  const handleImportConfig = async () => {
    try {
      if (isTauriRuntime()) {
        const res = await apiImportConfigWithDialog();
        if (!res) return;
        importConfigJson(res.content);
        await saveSettingsToFile();
        setConfigStatusMsg({
          type: "ok",
          text: format(t.settings.config.importSuccess, { path: res.path }),
        });
        onNotify?.(format(t.toasts.configImported, { path: res.path }));
      } else {
        fileInputRef.current?.click();
      }
    } catch (err) {
      setConfigStatusMsg({
        type: "err",
        text: format(t.settings.config.importFailed, { error: String(err) }),
      });
    }
  };

  const handleWebFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const content = String(ev.target?.result || "");
        importConfigJson(content);
        await saveSettingsToFile();
        setConfigStatusMsg({
          type: "ok",
          text: format(t.settings.config.importSuccess, { path: file.name }),
        });
        onNotify?.(format(t.toasts.configImported, { path: file.name }));
      } catch (err) {
        setConfigStatusMsg({
          type: "err",
          text: format(t.settings.config.parseFailed, { error: String(err) }),
        });
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-white">
              {t.settings.title}
            </h2>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium">
              <Check size={12} />
              {t.settings.autoSaveBadge}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-slate-800 bg-slate-950/30 text-xs overflow-x-auto">
          <button
            type="button"
            data-testid="settings-tab-appearance"
            onClick={() => setActiveTab("appearance")}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "appearance"
                ? "border-accent-500 text-accent-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Type size={15} />
            <span>{t.settings.tabs.appearance}</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-shortcuts"
            onClick={() => setActiveTab("shortcuts")}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "shortcuts"
                ? "border-accent-500 text-accent-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Keyboard size={15} />
            <span>{t.settings.tabs.shortcuts}</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-queue"
            onClick={() => setActiveTab("queue")}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "queue"
                ? "border-accent-500 text-accent-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShieldCheck size={15} />
            <span>{t.settings.tabs.queue}</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-plugins"
            onClick={() => setActiveTab("plugins")}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "plugins"
                ? "border-cyan-500 text-cyan-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Boxes size={15} />
            <span>{t.settings.tabs.plugins}</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-config"
            onClick={() => setActiveTab("config")}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "config"
                ? "border-emerald-500 text-emerald-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <FileJson size={15} />
            <span>{t.settings.tabs.config}</span>
          </button>
          <button
            type="button"
            data-testid="settings-tab-logs"
            onClick={() => {
              setActiveTab("logs");
              refreshLogs();
            }}
            className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-medium transition-colors shrink-0 ${
              activeTab === "logs"
                ? "border-amber-500 text-amber-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <TerminalSquare size={15} />
            <span>{t.settings.tabs.logs}</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {activeTab === "appearance" && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-200 font-medium flex items-center gap-1.5">
                      <Palette size={14} className="text-accent-400 shrink-0" />
                      <span>{t.settings.theme.label}</span>
                    </label>
                    <button
                      type="button"
                      data-testid="reset-color-style-btn"
                      onClick={() => resetColorStyle()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                    >
                      <RotateCcw size={11} />
                      <span>{t.settings.theme.resetColorStyle}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 mb-3">
                    {t.settings.theme.hint}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: "dark", label: t.settings.theme.dark, icon: Moon },
                        { id: "light", label: t.settings.theme.light, icon: Sun },
                        { id: "system", label: t.settings.theme.system, icon: Monitor },
                      ] as const
                    ).map((item) => {
                      const isSelected = theme === item.id;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`theme-option-${item.id}`}
                          onClick={() => setTheme(item.id)}
                          className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-medium transition-all ${
                            isSelected
                              ? "bg-accent-600/20 border-accent-500 text-white shadow-sm"
                              : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Icon size={14} className="shrink-0" />
                            <span>{item.label}</span>
                          </span>
                          {isSelected && (
                            <Check size={14} className="text-accent-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Style Presets */}
                <div className="pt-3 border-t border-slate-800/80">
                  <label className="block text-slate-200 font-medium mb-1">
                    {t.settings.theme.colorStyleLabel}
                  </label>
                  <p className="text-[11px] text-slate-400 mb-3">
                    {t.settings.theme.colorStyleHint}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {COLOR_PRESETS.map((preset) => {
                      const isSelected = colorPreset === preset.id;
                      const palette =
                        resolvedTheme === "light" ? preset.light : preset.dark;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`color-preset-option-${preset.id}`}
                          onClick={() => setColorPreset(preset.id)}
                          className={`flex flex-col gap-2 p-2.5 rounded-lg border text-left transition-all ${
                            isSelected
                              ? "bg-accent-600/20 border-accent-500 text-white shadow-sm"
                              : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs font-medium truncate">
                              {COLOR_PRESET_LABELS[preset.id]}
                            </span>
                            {isSelected && (
                              <Check
                                size={13}
                                className="text-accent-400 shrink-0"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-4 h-4 rounded-sm border border-slate-600/50"
                              style={{ backgroundColor: `rgb(${palette[950]})` }}
                            />
                            <span
                              className="w-4 h-4 rounded-sm border border-slate-600/50"
                              style={{ backgroundColor: `rgb(${palette[900]})` }}
                            />
                            <span
                              className="w-4 h-4 rounded-sm border border-slate-600/50"
                              style={{ backgroundColor: `rgb(${palette[100]})` }}
                            />
                            <span
                              className="w-4 h-4 rounded-full border border-white/20"
                              style={{
                                backgroundColor: resolveAccentHex(
                                  preset.defaultAccent
                                ),
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Color Picker */}
                <div className="pt-3 border-t border-slate-800/80">
                  <label className="block text-slate-200 font-medium mb-1">
                    {t.settings.theme.accentLabel}
                  </label>
                  <p className="text-[11px] text-slate-400 mb-3">
                    {t.settings.theme.accentHint}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_PRESETS.map((item) => {
                      const isSelected = accentColor === item.id;
                      const label = t.settings.theme.accents[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`accent-option-${item.id}`}
                          onClick={() => setAccentColor(item.id)}
                          title={label}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                            isSelected
                              ? "bg-accent-600/20 border-accent-500 text-white shadow-sm"
                              : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                            style={{ backgroundColor: item.hex }}
                          />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                    <label
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                        isCustomAccent
                          ? "bg-accent-600/20 border-accent-500 text-white shadow-sm"
                          : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <input
                        type="color"
                        data-testid="accent-custom-input"
                        value={currentAccentHex}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                      />
                      <span>{t.settings.theme.customAccent}</span>
                      {isCustomAccent && (
                        <span className="font-mono text-[10px] text-slate-400 uppercase">
                          {currentAccentHex}
                        </span>
                      )}
                    </label>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-200 font-medium">
                    {t.settings.language.label}
                  </label>
                  <span className="text-[11px] text-slate-400 font-normal">
                    {currentLanguageSetting === "auto"
                      ? `(${t.settings.language.auto}: ${effectiveLanguage})`
                      : ""}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mb-3">
                  {t.settings.language.hint}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: "auto", label: t.settings.language.auto },
                      { id: "zh-TW", label: t.settings.language.zhTW },
                      { id: "en", label: t.settings.language.en },
                    ] as const
                  ).map((item) => {
                    const isSelected = currentLanguageSetting === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLanguage(item.id)}
                        className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-accent-600/20 border-accent-500 text-white shadow-sm"
                            : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <span>{item.label}</span>
                        {isSelected && (
                          <Check size={14} className="text-accent-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-slate-200 font-medium mb-2">
                  {t.settings.font.familyLabel}
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {AVAILABLE_FONTS.map((f, idx) => {
                    const selected = fontSettings.fontFamily === f.value;
                    const fontKey = FONT_I18N_KEYS[idx];
                    const fontLabel = fontKey ? t.fonts[fontKey] : f.label;
                    return (
                      <button
                        key={f.value}
                        type="button"
                        onClick={() =>
                          updateFontSettings({ fontFamily: f.value })
                        }
                        style={{ fontFamily: f.value }}
                        className={`flex items-center justify-between p-3 rounded-lg border text-left transition-all ${
                          selected
                            ? "bg-accent-600/20 border-accent-500 text-white"
                            : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <span>{fontLabel}</span>
                        {selected && (
                          <Check size={15} className="text-accent-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-slate-200 font-medium mb-1.5">
                  {t.settings.font.customFontLabel}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customFontInput}
                    onChange={(e) => setCustomFontInput(e.target.value)}
                    placeholder={t.settings.font.customFontPlaceholder}
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customFontInput.trim()) {
                        updateFontSettings({
                          fontFamily: customFontInput.trim(),
                        });
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 text-white font-medium"
                  >
                    {t.settings.font.applyCustomFont}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-slate-200">
                      {t.settings.font.size}
                    </span>
                    <span className="text-accent-400 font-mono font-semibold">
                      {fontSettings.fontSizePx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={24}
                    step={1}
                    value={fontSettings.fontSizePx}
                    onChange={(e) =>
                      updateFontSettings({
                        fontSizePx: Number(e.target.value),
                      })
                    }
                    className="w-full accent-accent-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                    <span>11px</span>
                    <span>14px</span>
                    <span>24px</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-slate-200">
                      {t.settings.font.uiSize}
                    </span>
                    <span className="text-purple-400 font-mono font-semibold">
                      {fontSettings.uiFontSizePx || 14} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={22}
                    step={1}
                    value={fontSettings.uiFontSizePx || 14}
                    onChange={(e) =>
                      updateFontSettings({
                        uiFontSizePx: Number(e.target.value),
                      })
                    }
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                    <span>{t.settings.font.compact}</span>
                    <span>{t.settings.font.standard}</span>
                    <span>{t.settings.font.large}</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-slate-200">
                      {t.settings.font.rowHeight}
                    </span>
                    <span className="text-emerald-400 font-mono font-semibold">
                      {fontSettings.rowHeightPx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={26}
                    max={58}
                    step={2}
                    value={fontSettings.rowHeightPx}
                    onChange={(e) =>
                      updateFontSettings({
                        rowHeightPx: Number(e.target.value),
                      })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                    <span>26px</span>
                    <span>34px</span>
                    <span>58px</span>
                  </div>
                </div>
              </div>

              <div
                style={{
                  fontFamily: fontSettings.fontFamily,
                  fontSize: `${fontSettings.fontSizePx}px`,
                }}
                className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-1"
              >
                <div className="text-xs text-slate-400 mb-1">
                  {t.settings.font.livePreviewLabel}
                </div>
                <div className="text-white font-medium">
                  D:/projects/rust_file_manager/Cargo.toml — 128.4 KB
                </div>
                <div className="text-slate-300">
                  {t.settings.font.livePreviewSample}
                </div>
              </div>
            </div>
          )}

          {activeTab === "shortcuts" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 bg-slate-950/60 p-3 rounded-lg border border-slate-800">
                <p className="text-slate-300">{t.settings.shortcuts.intro}</p>
                <button
                  type="button"
                  onClick={resetKeybindings}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                >
                  <RotateCcw size={13} />
                  <span>{t.settings.shortcuts.resetAll}</span>
                </button>
              </div>

              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden">
                {keybindings.map((kb) => {
                  const isRecording = recordingId === kb.id;
                  const localizedKb = t.keybindings[kb.id];
                  return (
                    <div
                      key={kb.id}
                      className="flex items-center justify-between px-4 py-2.5 bg-slate-950/40 hover:bg-slate-900/80"
                    >
                      <div>
                        <div className="font-medium text-slate-200">
                          {localizedKb?.label || kb.label}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {localizedKb?.description || kb.description}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRecordingId(isRecording ? null : kb.id)
                          }
                          onKeyDown={(e) => {
                            if (!isRecording) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (e.key === "Escape") {
                              setRecordingId(null);
                              return;
                            }
                            const combo = keyboardEventToCombo(e);
                            if (
                              combo &&
                              !["Ctrl", "Alt", "Shift"].includes(combo)
                            ) {
                              updateKeybinding(kb.id, combo);
                              setRecordingId(null);
                            }
                          }}
                          className={`min-w-[120px] px-3 py-1.5 rounded font-mono text-xs border transition-all ${
                            isRecording
                              ? "bg-amber-500/20 border-amber-400 text-amber-300 animate-pulse"
                              : "bg-slate-900 border-slate-700 text-accent-300 hover:border-accent-500"
                          }`}
                        >
                          {isRecording
                            ? t.settings.shortcuts.pressNewCombo
                            : kb.keyCombo}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "queue" && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="font-medium text-slate-200">
                  {t.settings.queue.conflictTitle}
                </div>
                <p className="text-slate-400">
                  {t.settings.queue.conflictDesc}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  {(
                    [
                      {
                        id: "ask",
                        title: t.settings.queue.strategyAskTitle,
                        desc: t.settings.queue.strategyAskDesc,
                      },
                      {
                        id: "rename",
                        title: t.settings.queue.strategyRenameTitle,
                        desc: t.settings.queue.strategyRenameDesc,
                      },
                      {
                        id: "overwrite",
                        title: t.settings.queue.strategyOverwriteTitle,
                        desc: t.settings.queue.strategyOverwriteDesc,
                      },
                      {
                        id: "skip",
                        title: t.settings.queue.strategySkipTitle,
                        desc: t.settings.queue.strategySkipDesc,
                      },
                    ] as { id: ConflictStrategy; title: string; desc: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setConflictStrategy(item.id)}
                      className={`p-3.5 rounded-lg border text-left transition-all ${
                        conflictStrategy === item.id
                          ? "bg-accent-600/20 border-accent-500 text-white"
                          : "bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="font-semibold mb-1">{item.title}</div>
                      <div className="text-[11px] text-slate-400">
                        {item.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-200">
                      {t.settings.queue.deleteConfirmTitle}
                    </div>
                    <p className="text-slate-400 mt-0.5">
                      {t.settings.queue.deleteConfirmDesc}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 shrink-0">
                    <input
                      type="checkbox"
                      checked={confirmDelete}
                      onChange={(e) => setConfirmDelete(e.target.checked)}
                      className="rounded border-slate-600 accent-accent-500"
                    />
                    <span className="font-medium">
                      {confirmDelete
                        ? t.settings.queue.deleteConfirmEnabled
                        : t.settings.queue.deleteConfirmDisabled}
                    </span>
                  </label>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-200">
                      {t.settings.queue.retentionTitle}
                    </div>
                    <p className="text-slate-400 mt-0.5">
                      {t.settings.queue.retentionDesc}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 shrink-0">
                    <input
                      type="checkbox"
                      checked={queueRetention.keepHistory}
                      onChange={(e) =>
                        updateQueueRetention({ keepHistory: e.target.checked })
                      }
                      className="rounded border-slate-600 accent-accent-500"
                    />
                    <span className="font-medium">
                      {queueRetention.keepHistory
                        ? t.settings.queue.keepHistoryEnabled
                        : t.settings.queue.keepHistoryDisabled}
                    </span>
                  </label>
                </div>

                {queueRetention.keepHistory && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                    <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200">
                          {t.settings.queue.retentionDaysTitle}
                        </span>
                        <span className="text-accent-400 font-mono font-semibold">
                          {format(t.settings.queue.retentionDaysValue, {
                            days: queueRetention.retentionDays,
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={queueRetention.retentionDays}
                          onChange={(e) =>
                            updateQueueRetention({
                              retentionDays: Math.max(
                                1,
                                Math.min(365, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                        <div className="flex items-center gap-1">
                          {[1, 3, 7, 14, 30].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() =>
                                updateQueueRetention({ retentionDays: d })
                              }
                              className={`px-2 py-1 rounded text-[11px] ${
                                queueRetention.retentionDays === d
                                  ? "bg-accent-600 text-white"
                                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                              }`}
                            >
                              {format(t.settings.queue.retentionDaysBtn, {
                                days: d,
                              })}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {format(t.settings.queue.retentionDaysHint, {
                          days: queueRetention.retentionDays,
                        })}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200">
                          {t.settings.queue.maxEventsTitle}
                        </span>
                        <span className="text-emerald-400 font-mono font-semibold">
                          {format(t.settings.queue.maxEventsValue, {
                            count: queueRetention.maxEvents,
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={queueRetention.maxEvents}
                          onChange={(e) =>
                            updateQueueRetention({
                              maxEvents: Math.max(
                                1,
                                Math.min(1000, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                        <div className="flex items-center gap-1">
                          {[10, 30, 50, 100, 200].map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() =>
                                updateQueueRetention({ maxEvents: cnt })
                              }
                              className={`px-2 py-1 rounded text-[11px] ${
                                queueRetention.maxEvents === cnt
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                              }`}
                            >
                              {format(t.settings.queue.maxEventsBtn, {
                                count: cnt,
                              })}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {format(t.settings.queue.maxEventsHint, {
                          count: queueRetention.maxEvents,
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "plugins" && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-900/60 border border-slate-800 rounded-lg text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-semibold text-slate-200">
                      {t.settings.plugins.title}
                    </span>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {t.settings.plugins.desc}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <button
                      type="button"
                      data-testid="install-external-plugin-btn"
                      disabled={installingPlugin}
                      title={t.settings.plugins.installTooltip}
                      onClick={async () => {
                        setInstallingPlugin(true);
                        try {
                          const res = await installExternalPluginFromDialog();
                          if (res) {
                            onNotify?.(
                              format(
                                res.replaced
                                  ? t.settings.plugins.upgradedToast
                                  : t.settings.plugins.installedToast,
                                {
                                  name: res.installed.name,
                                  version: res.installed.version,
                                }
                              )
                            );
                          }
                        } catch (err) {
                          onNotify?.(String(err));
                        } finally {
                          setInstallingPlugin(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-medium transition-colors disabled:opacity-50"
                    >
                      <Upload size={12} />
                      <span>
                        {installingPlugin
                          ? t.settings.plugins.installingBtn
                          : t.settings.plugins.installBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={reloadingPlugins}
                      title={t.settings.plugins.reloadTooltip}
                      onClick={async () => {
                        setReloadingPlugins(true);
                        try {
                          const scan = await reloadExternalPlugins();
                          onNotify?.(
                            format(t.settings.plugins.reloadedToast, {
                              count: scan.plugins.length,
                            })
                          );
                        } catch (err) {
                          onNotify?.(String(err));
                        } finally {
                          setReloadingPlugins(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium transition-colors disabled:opacity-50"
                    >
                      <RefreshCw
                        size={12}
                        className={reloadingPlugins ? "animate-spin" : ""}
                      />
                      <span>{t.settings.plugins.reloadBtn}</span>
                    </button>
                    <button
                      type="button"
                      title={t.settings.plugins.openDirTooltip}
                      onClick={async () => {
                        try {
                          await apiOpenPluginsDir();
                        } catch (err) {
                          onNotify?.(String(err));
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-medium transition-colors"
                    >
                      <ExternalLink size={12} />
                      <span>{t.settings.plugins.openDirBtn}</span>
                    </button>
                  </div>
                </div>
                {externalPluginScan.pluginsDir && (
                  <div className="flex items-center gap-2 text-[10px] text-slate-400 bg-slate-950/70 px-2.5 py-1.5 rounded border border-slate-800/80">
                    <span className="shrink-0 text-slate-500">
                      {t.settings.plugins.pluginsDirLabel}:
                    </span>
                    <span
                      className="font-mono text-slate-300 truncate"
                      title={externalPluginScan.pluginsDir}
                    >
                      {externalPluginScan.pluginsDir}
                    </span>
                  </div>
                )}
                {externalPluginScan.errors.length > 0 && (
                  <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-1">
                    <div className="font-semibold text-amber-300">
                      {t.settings.plugins.loadErrorsTitle}
                    </div>
                    {externalPluginScan.errors.map((err, idx) => (
                      <div key={idx} className="font-mono text-[10px] break-all">
                        {err.pluginDir}: {err.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-slate-200">
                      {t.settings.preview.title}
                    </span>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {t.settings.preview.maxSizeHint}
                    </p>
                  </div>
                  <span className="font-mono text-xs px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-cyan-300 font-semibold shrink-0">
                    {formatBytes(maxPreviewSizeBytes)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {[
                    { label: "1 MB", bytes: 1 * 1024 * 1024 },
                    { label: "2 MB", bytes: 2 * 1024 * 1024 },
                    {
                      label: `5 MB (${t.common.defaultTag})`,
                      bytes: 5 * 1024 * 1024,
                    },
                    { label: "10 MB", bytes: 10 * 1024 * 1024 },
                    { label: "20 MB", bytes: 20 * 1024 * 1024 },
                    { label: "50 MB", bytes: 50 * 1024 * 1024 },
                    { label: "100 MB", bytes: 100 * 1024 * 1024 },
                  ].map((preset) => {
                    const isSelected = maxPreviewSizeBytes === preset.bytes;
                    return (
                      <button
                        key={preset.bytes}
                        type="button"
                        onClick={() => setMaxPreviewSizeBytes(preset.bytes)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-sm"
                            : "bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
                <div>
                  <span className="font-semibold text-slate-200 text-xs">
                    {t.settings.preview.extRulesTitle}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    {t.settings.preview.extRulesDesc}
                  </p>
                </div>

                {/* Additional Allowed Text Extensions */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-emerald-300">
                    {t.settings.preview.allowedExtLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={allowedExtInput}
                      onChange={(e) => setAllowedExtInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === ",") {
                          e.preventDefault();
                          handleCommitAllowedExt();
                        }
                      }}
                      placeholder={t.settings.preview.allowedExtPlaceholder}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleCommitAllowedExt}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition-colors"
                    >
                      {t.settings.preview.addBtn}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                    {previewAllowedExtensions.length === 0 ? (
                      <span className="text-[11px] text-slate-500 italic">
                        {t.settings.preview.allowedExtEmpty}
                      </span>
                    ) : (
                      previewAllowedExtensions.map((ext) => (
                        <span
                          key={ext}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-[11px]"
                        >
                          <span>.{ext}</span>
                          <button
                            type="button"
                            onClick={() => removePreviewAllowedExtension(ext)}
                            title={format(t.settings.preview.removeExtTooltip, {
                              ext,
                            })}
                            className="hover:text-white transition-colors"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                {/* Excluded Extensions */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <label className="block text-[11px] font-medium text-amber-300">
                    {t.settings.preview.excludedExtLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={excludedExtInput}
                      onChange={(e) => setExcludedExtInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === ",") {
                          e.preventDefault();
                          handleCommitExcludedExt();
                        }
                      }}
                      placeholder={t.settings.preview.excludedExtPlaceholder}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleCommitExcludedExt}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-medium transition-colors"
                    >
                      {t.settings.preview.addBtn}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                    {previewExcludedExtensions.length === 0 ? (
                      <span className="text-[11px] text-slate-500 italic">
                        {t.settings.preview.excludedExtEmpty}
                      </span>
                    ) : (
                      previewExcludedExtensions.map((ext) => (
                        <span
                          key={ext}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[11px]"
                        >
                          <span>.{ext}</span>
                          <button
                            type="button"
                            onClick={() => removePreviewExcludedExtension(ext)}
                            title={format(t.settings.preview.removeExtTooltip, {
                              ext,
                            })}
                            className="hover:text-white transition-colors"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5" data-registry-version={pluginRegistryVersion}>
                {pluginRegistry.getAllPlugins().map((plugin) => {
                  const isEnabled =
                    pluginsConfig[plugin.id] ?? plugin.defaultEnabled;
                  const builtinKey = BUILTIN_PLUGIN_I18N_MAP[plugin.id];
                  const displayName = builtinKey
                    ? t.plugins.builtinNames[builtinKey].name
                    : plugin.name;
                  const displayDesc = builtinKey
                    ? t.plugins.builtinNames[builtinKey].description
                    : plugin.description;
                  return (
                    <div
                      key={plugin.id}
                      className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/40 flex items-center justify-between hover:bg-slate-900/70 transition-colors"
                    >
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-200 text-xs">
                            {displayName}
                          </span>
                          {plugin.source === "external" && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-medium">
                              {t.settings.plugins.externalBadge}
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                            v{plugin.version}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 font-mono">
                            {plugin.id}
                          </span>
                          {plugin.extensions &&
                            plugin.extensions.length > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 text-emerald-400 font-mono">
                                {plugin.extensions.slice(0, 4).join(", ")}
                                {plugin.extensions.length > 4 ? "..." : ""}
                              </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {displayDesc}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {plugin.source === "external" && (
                          <button
                            type="button"
                            disabled={uninstallingPluginId === plugin.id}
                            title={t.settings.plugins.uninstallTooltip}
                            onClick={async () => {
                              setUninstallingPluginId(plugin.id);
                              try {
                                await uninstallExternalPlugin(plugin.id);
                                onNotify?.(
                                  format(t.settings.plugins.uninstalledToast, {
                                    name: displayName,
                                  })
                                );
                              } catch (err) {
                                onNotify?.(String(err));
                              } finally {
                                setUninstallingPluginId(null);
                              }
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-colors disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={isEnabled}
                            onChange={() =>
                              setPluginEnabled(plugin.id, !isEnabled)
                            }
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></div>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "config" && (
            <div className="space-y-4">
              {configStatusMsg && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                    configStatusMsg.type === "ok"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                  }`}
                >
                  <span>{configStatusMsg.text}</span>
                  <button
                    type="button"
                    onClick={() => setConfigStatusMsg(null)}
                    className="text-slate-400 hover:text-white ml-2 p-0.5 rounded"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-200 text-xs flex items-center gap-2">
                    <FileJson size={16} className="text-amber-400" />
                    <span>{t.settings.config.pathTitle}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={configPathInput}
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-mono text-xs select-all focus:outline-none focus:border-accent-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (configPathInput)
                        apiRevealInShell(configPathInput).catch(() => {});
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium transition-colors shrink-0"
                    title={t.settings.config.revealTooltip}
                  >
                    <ExternalLink size={14} className="text-cyan-400" />
                    <span>{t.settings.config.revealBtn}</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.settings.config.autoSaveNote}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-semibold text-slate-200 text-xs">
                  {t.settings.config.backupTitle}
                </div>
                <p className="text-[11px] text-slate-400">
                  {t.settings.config.backupDesc}
                </p>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleExportConfig}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium shadow-md transition-colors"
                  >
                    <Download size={15} />
                    <span>{t.settings.config.exportBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleImportConfig}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent-600 hover:bg-accent-500 text-white text-xs font-medium shadow-md transition-colors"
                  >
                    <Upload size={15} />
                    <span>{t.settings.config.importBtn}</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleWebFileInputChange}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-200 text-xs flex items-center gap-2">
                    <History size={16} className="text-cyan-400" />
                    <span>{t.settings.config.historyTitle}</span>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono">
                    {t.settings.config.historyCapBadge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t.settings.config.historyDesc}
                </p>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      clearAllTabHistory();
                      await flushAutoSave();
                      onNotify?.(t.settings.config.historyCleared);
                      setConfigStatusMsg({
                        type: "ok",
                        text: t.settings.config.historyClearedStatus,
                      });
                    }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-200 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 text-xs font-medium transition-colors"
                  >
                    <Trash2 size={14} className="text-rose-400" />
                    <span>{t.settings.config.clearAllHistoryBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "logs" && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-200">
                      {t.settings.logs.title}
                    </div>
                    <p className="text-slate-400 mt-0.5">
                      {t.settings.logs.desc}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-700 shrink-0">
                    {(
                      [
                        { id: "json", label: t.settings.logs.formatJsonLabel },
                        { id: "text", label: t.settings.logs.formatTextLabel },
                      ] as { id: LogFormat; label: string }[]
                    ).map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={async () => {
                          setLogFormat(fmt.id);
                          await apiSetLogFormat(fmt.id);
                          await refreshLogs();
                          onNotify?.(
                            format(t.settings.logs.formatSwitched, {
                              label: fmt.label,
                            })
                          );
                        }}
                        className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                          logFormat === fmt.id
                            ? "bg-amber-500 text-slate-950 font-semibold"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div>
                    <div className="font-semibold text-xs text-slate-300">
                      {t.settings.logs.levelTitle}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {t.settings.logs.levelDesc}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700 shrink-0">
                    {(
                      [
                        {
                          id: "error",
                          label: t.settings.logs.levelErrorDefault,
                        },
                        { id: "warn", label: "WARN" },
                        { id: "info", label: "INFO" },
                        { id: "debug", label: "DEBUG" },
                      ] as { id: LogLevel; label: string }[]
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={async () => {
                          setLogLevel(lvl.id);
                          await apiSetLogLevel(lvl.id);
                          await refreshLogs();
                          onNotify?.(
                            format(t.settings.logs.levelSwitched, {
                              label: lvl.label,
                            })
                          );
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          logLevel === lvl.id
                            ? "bg-rose-500 text-white font-semibold"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="font-mono text-[11px] text-slate-300 truncate">
                    {t.settings.logs.logPathLabel}{" "}
                    <span className="text-amber-300">{logFilePath}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (logFilePath)
                          apiRevealInShell(logFilePath).catch(() => {});
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                    >
                      <ExternalLink size={12} />
                      <span>{t.settings.config.revealBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={refreshLogs}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                    >
                      <RefreshCw
                        size={12}
                        className={
                          loadingLogs ? "animate-spin text-accent-400" : ""
                        }
                      />
                      <span>{t.common.refresh}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClearLogs();
                        await refreshLogs();
                        onNotify?.(t.settings.logs.cleared);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300"
                    >
                      <Trash2 size={12} />
                      <span>{t.settings.logs.clearBtn}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {["ALL", "INFO", "WARN", "ERROR", "PANIC"].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setLogLevelFilter(lv)}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono font-medium ${
                        logLevelFilter === lv
                          ? "bg-accent-600 text-white"
                          : "bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {lv}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-400">
                  {format(t.settings.logs.recentEvents, {
                    count: logRecords.length,
                  })}
                </span>
              </div>

              <div className="max-h-72 overflow-y-auto rounded-lg bg-slate-950 border border-slate-800 p-3 space-y-1.5 font-mono text-[11px] select-text">
                {logRecords
                  .filter(
                    (r) =>
                      logLevelFilter === "ALL" ||
                      r.level.toUpperCase() === logLevelFilter
                  )
                  .map((rec, idx) => (
                    <div
                      key={`${rec.timestamp}_${idx}`}
                      className="p-2 rounded bg-slate-900/80 border border-slate-800/80 break-all"
                    >
                      {logFormat === "json" ? (
                        <span className="text-slate-300">
                          {JSON.stringify(rec)}
                        </span>
                      ) : (
                        <div>
                          <span className="text-slate-500">
                            {rec.timestamp}{" "}
                          </span>
                          <span
                            className={
                              rec.level === "ERROR" || rec.level === "PANIC"
                                ? "text-rose-400 font-bold"
                                : rec.level === "WARN"
                                ? "text-amber-400 font-semibold"
                                : "text-emerald-400"
                            }
                          >
                            [{rec.level}]
                          </span>{" "}
                          <span className="text-cyan-400">[{rec.target}]</span>{" "}
                          <span className="text-slate-200">{rec.message}</span>
                          {rec.context && (
                            <span className="text-slate-400">
                              {" "}
                              {JSON.stringify(rec.context)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/80 text-xs">
          <div className="flex items-center gap-2">
            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition-colors"
              >
                <RotateCcw size={13} />
                <span>{t.settings.footer.resetAllBtn}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-rose-950/50 border border-rose-500/40 px-3 py-1 rounded-lg">
                <span className="text-rose-200 font-medium">
                  {t.settings.footer.resetConfirmPrompt}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    resetToFactoryDefaults();
                    await flushAutoSave();
                    setConfirmResetAll(false);
                    onNotify?.(t.settings.footer.resetDoneToast);
                  }}
                  className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                >
                  {t.settings.footer.confirmResetBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  {t.common.cancel}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="px-5 py-1.5 rounded-lg bg-accent-600 hover:bg-accent-500 text-xs text-white font-medium"
          >
            {t.settings.footer.doneBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
