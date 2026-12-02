import type { PreviewPlugin } from "../../src/plugins/types";
import { ImagePreviewComponent } from "./ImagePreviewComponent";

export const imagePlugin: PreviewPlugin = {
  id: "rfm.preview.image",
  name: "Image & Vector Previewer",
  description: "Supports PNG, JPG, WebP, GIF, SVG, and BMP with zoom, rotate, and resolution info",
  version: "1.0.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp", ".ico", ".tiff", ".avif"],
  supports: (entry) => {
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

export default imagePlugin;
