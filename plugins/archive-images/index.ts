import type { PreviewPlugin } from "../../src/plugins/types";
import { ArchiveImagePreviewComponent } from "./ArchiveImagePreviewComponent";
import {
  isSupportedArchiveEntry,
  SUPPORTED_ARCHIVE_EXTENSIONS,
} from "./archiveImageUtils";

export const archiveImagesPlugin: PreviewPlugin = {
  id: "builtin.archive",
  name: "Archive Browser & Previewer",
  description:
    "Browse ZIP, CBZ, 7Z, CB7, RAR, CBR, TAR, TAR.GZ, and TGZ archives in Dual Pane and preview internal files using any enabled plugin",
  version: "2.0.0",
  category: "viewer",
  defaultEnabled: true,
  bypassSizeLimit: true,
  extensions: [...SUPPORTED_ARCHIVE_EXTENSIONS],
  supports: (entry) => isSupportedArchiveEntry(entry),
  component: ArchiveImagePreviewComponent,
};

export default archiveImagesPlugin;
