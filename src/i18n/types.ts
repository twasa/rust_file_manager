export type AppLanguage = "zh-TW" | "en" | "auto";
export type SupportedLanguage = "zh-TW" | "en";

export interface Translations {
  common: {
    confirm: string;
    cancel: string;
    save: string;
    close: string;
    apply: string;
    delete: string;
    rename: string;
    copy: string;
    cut: string;
    paste: string;
    search: string;
    loading: string;
    error: string;
    success: string;
    warning: string;
    itemsCount: string;
    selectedCount: string;
    emptyFolder: string;
  };
  sidebar: {
    bookmarks: string;
    quickAccess: string;
    drives: string;
    refreshDrives: string;
    addBookmark: string;
    removeBookmark: string;
    settings: string;
  };
  tabBar: {
    newTab: string;
    closeTab: string;
    closeOtherTabs: string;
    duplicateTab: string;
  };
  fileTable: {
    name: string;
    dateModified: string;
    size: string;
    type: string;
    folder: string;
    file: string;
  };
  contextMenu: {
    open: string;
    openInNewTab: string;
    copy: string;
    cut: string;
    paste: string;
    rename: string;
    batchRename: string;
    delete: string;
    details: string;
    showInExplorer: string;
    copyPath: string;
    bookmarkDir: string;
    batchBookmarkDirs: string;
  };
  settings: {
    title: string;
    tabs: {
      appearance: string;
      shortcuts: string;
      queue: string;
      plugins: string;
      config: string;
      logs: string;
    };
    language: {
      label: string;
      auto: string;
      zhTW: string;
      en: string;
      hint: string;
    };
    font: {
      family: string;
      size: string;
      rowHeight: string;
      uiSize: string;
    };
    preview: {
      title: string;
      maxSize: string;
    };
  };
  deleteModal: {
    title: string;
    moveToTrashMessage: string;
    permanentDeleteMessage: string;
    moveToTrash: string;
    permanentDelete: string;
  };
  detailsModal: {
    title: string;
    fileName: string;
    filePath: string;
    fileSize: string;
    created: string;
    modified: string;
    accessed: string;
    isReadOnly: string;
    calculateHash: string;
  };
}
