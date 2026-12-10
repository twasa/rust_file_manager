import { ImagePreviewComponent } from "../../../plugins/image/ImagePreviewComponent";
import { isVirtualArchivePath } from "../../../plugins/archive-images/archiveImageUtils";
import type { PreviewPlugin } from "../types";

export { ImagePreviewComponent };

export const imagePreviewPlugin: PreviewPlugin = {
  id: "builtin.image",
  name: "Image & Vector Previewer",
  description: "Supports PNG, JPG, WebP, GIF, SVG, and BMP with zoom, rotate, and resolution info",
  version: "1.0.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp", ".ico", ".tiff", ".avif"],
  supports: (entry) => {
    if (isVirtualArchivePath(entry.path)) return false;
    const ext = (entry.extension || "").toLowerCase();
    return (
      entry.kind === "image" ||
      ["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "ico", "tiff", "avif"].includes(
        ext
      )
    );
  },
  component: ImagePreviewComponent,
};
