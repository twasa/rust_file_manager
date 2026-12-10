import type { PreviewPlugin } from "../../src/plugins/types";
import { ArchiveImagePreviewComponent } from "./ArchiveImagePreviewComponent";
import {
  isSupportedArchiveEntry,
  isVirtualArchiveImageEntry,
  SUPPORTED_ARCHIVE_EXTENSIONS,
} from "./archiveImageUtils";

export const archiveImagesPlugin: PreviewPlugin = {
  id: "rfm.preview.archive-images",
  name: "Archive Image Previewer",
  description:
    "Browse ZIP, CBZ, 7Z, CB7, RAR, CBR, TAR, TAR.GZ, and TGZ archives in Dual Pane and preview images directly",
  version: "1.2.0",
  category: "viewer",
  defaultEnabled: true,
  bypassSizeLimit: true,
  extensions: [...SUPPORTED_ARCHIVE_EXTENSIONS],
  supports: (entry) =>
    isVirtualArchiveImageEntry(entry) || isSupportedArchiveEntry(entry),
  component: ArchiveImagePreviewComponent,
};

export default archiveImagesPlugin;
