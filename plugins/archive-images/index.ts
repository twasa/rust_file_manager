import type { PreviewPlugin } from "../../src/plugins/types";
import { ArchiveImagePreviewComponent } from "./ArchiveImagePreviewComponent";
import {
  isSupportedArchiveEntry,
  SUPPORTED_ARCHIVE_EXTENSIONS,
} from "./archiveImageUtils";

export const archiveImagesPlugin: PreviewPlugin = {
  id: "rfm.preview.archive-images",
  name: "Archive Image Previewer",
  description:
    "Browse and preview images inside ZIP, CBZ, 7Z, CB7, RAR, CBR, TAR, TAR.GZ, and TGZ archives without extracting",
  version: "1.1.0",
  category: "viewer",
  defaultEnabled: true,
  bypassSizeLimit: true,
  extensions: [...SUPPORTED_ARCHIVE_EXTENSIONS],
  supports: isSupportedArchiveEntry,
  component: ArchiveImagePreviewComponent,
};

export default archiveImagesPlugin;
